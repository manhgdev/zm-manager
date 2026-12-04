import AuthenticationServices
import LocalAuthentication
import UIKit
import WebKit

final class WebViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, ASWebAuthenticationPresentationContextProviding {
    private static let defaultServerURL = "https://vm.zivofly.com"
    private static let serverURLKey = "zm_server_url"
    private static let serverProfilesKey = "zm_server_profiles"
    private static let biometricLockKey = "zm_biometric_lock"

    private var webView: WKWebView!
    private var progressObserver: NSKeyValueObservation?
    private let progressBar = UIProgressView(progressViewStyle: .bar)
    private let refreshControl = UIRefreshControl()
    private let splashView = UIView()
    private let lockOverlay = UIView()
    private var authSession: ASWebAuthenticationSession?

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0.965, green: 0.973, blue: 0.969, alpha: 1.0)

        prewarmConnection()
        setupWebView()
        setupProgressBar()
        setupSplashOverlay()
        setupLockOverlay()

        if UserDefaults.standard.bool(forKey: Self.biometricLockKey) {
            showLockAndAuthenticate()
        } else {
            loadSavedServer()
        }
    }

    deinit {
        progressObserver?.invalidate()
    }

    private func prewarmConnection() {
        guard let url = URL(string: savedServerURL()) else { return }
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 6)
        req.httpMethod = "HEAD"
        URLSession.shared.dataTask(with: req) { _, _, _ in }.resume()
    }

    private func setupWebView() {
        let contentController = WKUserContentController()
        contentController.add(self, name: "zmOpenExternal")
        contentController.add(self, name: "zmCloseAuthSession")
        contentController.add(self, name: "zmSetServerUrl")
        contentController.add(self, name: "zmOpenNativeSettings")

        let prefs = WKWebpagePreferences()
        prefs.allowsContentJavaScript = true

        let config = WKWebViewConfiguration()
        config.userContentController = contentController
        config.websiteDataStore = .default()
        config.defaultWebpagePreferences = prefs
        config.allowsInlineMediaPlayback = true
        config.suppressesIncrementalRendering = false
        config.applicationNameForUserAgent = "ZMManagerApp/1.0"

        webView = WKWebView(frame: .zero, configuration: config)
        webView.translatesAutoresizingMaskIntoConstraints = false
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.allowsLinkPreview = false
        webView.scrollView.contentInsetAdjustmentBehavior = .automatic
        webView.isOpaque = false
        webView.backgroundColor = view.backgroundColor

        refreshControl.addTarget(self, action: #selector(handleRefresh), for: .valueChanged)
        webView.scrollView.refreshControl = refreshControl

        view.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
        ])

        progressObserver = webView.observe(\.estimatedProgress, options: [.new]) { [weak self] wv, _ in
            DispatchQueue.main.async {
                guard let self else { return }
                let p = Float(wv.estimatedProgress)
                self.progressBar.isHidden = p >= 1.0
                self.progressBar.setProgress(p, animated: true)
            }
        }
    }

    private func setupProgressBar() {
        progressBar.translatesAutoresizingMaskIntoConstraints = false
        progressBar.progressTintColor = UIColor(red: 0.094, green: 0.420, blue: 0.294, alpha: 1.0)
        progressBar.trackTintColor = .clear
        progressBar.isHidden = true
        view.addSubview(progressBar)
        NSLayoutConstraint.activate([
            progressBar.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            progressBar.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            progressBar.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            progressBar.heightAnchor.constraint(equalToConstant: 2),
        ])
    }

    private func setupSplashOverlay() {
        splashView.translatesAutoresizingMaskIntoConstraints = false
        splashView.backgroundColor = view.backgroundColor

        let label = UILabel()
        label.translatesAutoresizingMaskIntoConstraints = false
        label.text = "ZM Manager"
        label.font = .systemFont(ofSize: 22, weight: .bold)
        label.textColor = UIColor(red: 0.094, green: 0.420, blue: 0.294, alpha: 1.0)

        let spinner = UIActivityIndicatorView(style: .medium)
        spinner.translatesAutoresizingMaskIntoConstraints = false
        spinner.color = label.textColor
        spinner.startAnimating()

        splashView.addSubview(label)
        splashView.addSubview(spinner)
        view.addSubview(splashView)
        NSLayoutConstraint.activate([
            splashView.topAnchor.constraint(equalTo: view.topAnchor),
            splashView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            splashView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            splashView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            label.centerXAnchor.constraint(equalTo: splashView.centerXAnchor),
            label.centerYAnchor.constraint(equalTo: splashView.centerYAnchor, constant: -14),
            spinner.centerXAnchor.constraint(equalTo: splashView.centerXAnchor),
            spinner.topAnchor.constraint(equalTo: label.bottomAnchor, constant: 12),
        ])
    }

    private func hideSplash() {
        guard !splashView.isHidden, splashView.alpha > 0 else { return }
        UIView.animate(withDuration: 0.16, animations: {
            self.splashView.alpha = 0
        }, completion: { _ in
            self.splashView.isHidden = true
        })
    }

    private func setupLockOverlay() {
        lockOverlay.translatesAutoresizingMaskIntoConstraints = false
        lockOverlay.backgroundColor = view.backgroundColor
        lockOverlay.isHidden = true

        let btn = UIButton(type: .system)
        btn.translatesAutoresizingMaskIntoConstraints = false
        btn.setTitle("Mở khóa bằng Face ID", for: .normal)
        btn.titleLabel?.font = .systemFont(ofSize: 16, weight: .semibold)
        btn.tintColor = UIColor(red: 0.094, green: 0.420, blue: 0.294, alpha: 1.0)
        btn.addTarget(self, action: #selector(authenticateBiometric), for: .touchUpInside)

        lockOverlay.addSubview(btn)
        view.addSubview(lockOverlay)
        NSLayoutConstraint.activate([
            lockOverlay.topAnchor.constraint(equalTo: view.topAnchor),
            lockOverlay.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            lockOverlay.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            lockOverlay.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            btn.centerXAnchor.constraint(equalTo: lockOverlay.centerXAnchor),
            btn.centerYAnchor.constraint(equalTo: lockOverlay.centerYAnchor),
        ])
    }

    private func showLockAndAuthenticate() {
        lockOverlay.isHidden = false
        authenticateBiometric()
    }

    @objc private func authenticateBiometric() {
        let ctx = LAContext()
        var err: NSError?
        guard ctx.canEvaluatePolicy(.deviceOwnerAuthentication, error: &err) else {
            lockOverlay.isHidden = true
            loadSavedServer()
            return
        }
        ctx.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "Mở khóa ZM Manager") { [weak self] ok, _ in
            DispatchQueue.main.async {
                guard let self else { return }
                if ok {
                    self.lockOverlay.isHidden = true
                    if self.webView.url == nil {
                        self.loadSavedServer()
                    }
                }
            }
        }
    }

    private func savedServerURL() -> String {
        let raw = UserDefaults.standard.string(forKey: Self.serverURLKey)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return raw.isEmpty ? Self.defaultServerURL : raw
    }

    private func savedProfiles() -> [String] {
        var list = UserDefaults.standard.stringArray(forKey: Self.serverProfilesKey) ?? []
        if !list.contains(Self.defaultServerURL) { list.insert(Self.defaultServerURL, at: 0) }
        let cur = savedServerURL()
        if !list.contains(cur) { list.insert(cur, at: 0) }
        return list
    }

    private func saveServerURL(_ raw: String) {
        let clean = raw.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: "/+$", with: "", options: .regularExpression)
        guard !clean.isEmpty, let u = URL(string: clean), ["http", "https"].contains(u.scheme?.lowercased() ?? "") else { return }
        UserDefaults.standard.set(clean, forKey: Self.serverURLKey)
        var list = savedProfiles().filter { $0 != clean }
        list.insert(clean, at: 0)
        UserDefaults.standard.set(Array(list.prefix(8)), forKey: Self.serverProfilesKey)
    }

    private func loadSavedServer() {
        guard let url = URL(string: savedServerURL()) else { return }
        let req = URLRequest(url: url, cachePolicy: .useProtocolCachePolicy, timeoutInterval: 20)
        webView.load(req)
    }

    @objc private func handleRefresh() {
        webView.reload()
    }

    override func motionEnded(_ motion: UIEvent.EventSubtype, with event: UIEvent?) {
        if motion == .motionShake {
            presentNativeSettings()
        }
        super.motionEnded(motion, with: event)
    }

    func presentNativeSettings() {
        let sheet = UIAlertController(
            title: "ZM Manager · Cài đặt gốc",
            message: "Máy chủ hiện tại: \(savedServerURL())",
            preferredStyle: .actionSheet
        )
        for profile in savedProfiles() {
            let prefix = profile == savedServerURL() ? "✓ " : ""
            sheet.addAction(UIAlertAction(title: prefix + profile, style: .default) { _ in
                self.saveServerURL(profile)
                self.loadSavedServer()
            })
        }
        sheet.addAction(UIAlertAction(title: "+ Thêm / Đổi địa chỉ máy chủ…", style: .default) { _ in
            self.promptServerURL()
        })
        let bioOn = UserDefaults.standard.bool(forKey: Self.biometricLockKey)
        sheet.addAction(UIAlertAction(title: bioOn ? "Tắt khóa Face ID / Mật mã" : "Bật khóa Face ID / Mật mã", style: .default) { _ in
            UserDefaults.standard.set(!bioOn, forKey: Self.biometricLockKey)
        })
        sheet.addAction(UIAlertAction(title: "Tải lại trang", style: .default) { _ in
            self.webView.reload()
        })
        sheet.addAction(UIAlertAction(title: "Đóng", style: .cancel))
        if let pop = sheet.popoverPresentationController {
            pop.sourceView = view
            pop.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
            pop.permittedArrowDirections = []
        }
        present(sheet, animated: true)
    }

    private func promptServerURL() {
        let alert = UIAlertController(title: "Địa chỉ máy chủ", message: "Nhập URL ZM Manager (HTTPS hoặc mạng nội bộ):", preferredStyle: .alert)
        alert.addTextField { tf in
            tf.text = self.savedServerURL()
            tf.placeholder = Self.defaultServerURL
            tf.keyboardType = .URL
            tf.autocapitalizationType = .none
        }
        alert.addAction(UIAlertAction(title: "Kết nối", style: .default) { _ in
            if let text = alert.textFields?.first?.text {
                self.saveServerURL(text)
                self.loadSavedServer()
            }
        })
        alert.addAction(UIAlertAction(title: "Hủy", style: .cancel))
        present(alert, animated: true)
    }

    // MARK: - ASWebAuthenticationPresentationContextProviding

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        view.window ?? ASPresentationAnchor()
    }

    // MARK: - WKScriptMessageHandler

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        if message.name == "zmOpenExternal", let raw = message.body as? String, let url = URL(string: raw) {
            var launchURL = url
            if url.path.contains("/api/auth/google/login"), var comps = URLComponents(url: url, resolvingAgainstBaseURL: false) {
                var items = comps.queryItems ?? []
                if !items.contains(where: { $0.name == "callback_scheme" }) {
                    items.append(URLQueryItem(name: "callback_scheme", value: "zmmanager"))
                    comps.queryItems = items
                    if let updated = comps.url {
                        launchURL = updated
                    }
                }
            }
            let session = ASWebAuthenticationSession(url: launchURL, callbackURLScheme: "zmmanager") { [weak self] _, _ in
                DispatchQueue.main.async {
                    self?.authSession = nil
                }
            }
            session.presentationContextProvider = self
            session.prefersEphemeralWebBrowserSession = false
            authSession = session
            if !session.start() {
                UIApplication.shared.open(launchURL)
            }
        } else if message.name == "zmCloseAuthSession" {
            authSession?.cancel()
            authSession = nil
        } else if message.name == "zmSetServerUrl", let raw = message.body as? String {
            saveServerURL(raw)
            loadSavedServer()
        } else if message.name == "zmOpenNativeSettings" {
            presentNativeSettings()
        }
    }

    // MARK: - WKNavigationDelegate

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        hideSplash()
        if let session = authSession, let path = webView.url?.path, !path.hasPrefix("/login") {
            session.cancel()
            authSession = nil
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        hideSplash()
        refreshControl.endRefreshing()
        progressBar.isHidden = true
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        hideSplash()
        refreshControl.endRefreshing()
        progressBar.isHidden = true
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        hideSplash()
        refreshControl.endRefreshing()
        progressBar.isHidden = true
        let nsErr = error as NSError
        if nsErr.code == NSURLErrorCancelled { return }
        let alert = UIAlertController(
            title: "Không thể kết nối máy chủ",
            message: error.localizedDescription,
            preferredStyle: .alert
        )
        alert.addAction(UIAlertAction(title: "Thử lại", style: .default) { _ in
            self.loadSavedServer()
        })
        alert.addAction(UIAlertAction(title: "Chọn / Đổi máy chủ…", style: .default) { _ in
            self.presentNativeSettings()
        })
        alert.addAction(UIAlertAction(title: "Đóng", style: .cancel))
        present(alert, animated: true)
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        guard let url = navigationAction.request.url else {
            decisionHandler(.allow)
            return
        }
        let scheme = (url.scheme ?? "").lowercased()
        if scheme != "http" && scheme != "https" && scheme != "about" {
            UIApplication.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }
}
