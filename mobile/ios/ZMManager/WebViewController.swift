import ObjectiveC.runtime
import UIKit
import WebKit

/// WKWebView subclass that suppresses the iOS Safari form accessory bar (^ v Done).
private final class CleanWKWebView: WKWebView {
    private static var accessoryDisabled = false

    static func disableInputAccessoryViewOnce() {
        guard !accessoryDisabled else { return }
        accessoryDisabled = true
        guard let targetClass = NSClassFromString("WKContentView"),
              let method = class_getInstanceMethod(targetClass, #selector(getter: UIResponder.inputAccessoryView)) else {
            return
        }
        let nilBlock: @convention(block) (AnyObject) -> AnyObject? = { _ in nil }
        method_setImplementation(method, imp_implementationWithBlock(nilBlock))
    }
}

final class WebViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    private static let defaultServerURL = "https://vm.zivofly.com"
    private static let serverURLKey = "zm_server_url"

    private var webView: CleanWKWebView!
    private let refreshControl = UIRefreshControl()

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0.965, green: 0.973, blue: 0.969, alpha: 1.0)

        CleanWKWebView.disableInputAccessoryViewOnce()

        let contentController = WKUserContentController()
        contentController.add(self, name: "zmOpenExternal")
        contentController.add(self, name: "zmSetServerUrl")

        let config = WKWebViewConfiguration()
        config.userContentController = contentController
        config.websiteDataStore = .default()
        config.allowsInlineMediaPlayback = true

        webView = CleanWKWebView(frame: .zero, configuration: config)
        webView.translatesAutoresizingMaskIntoConstraints = false
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.scrollView.contentInsetAdjustmentBehavior = .automatic

        // Append ZMManagerApp/1.0 so backend treats this client as a persistent app session.
        let baseUA = WKWebView().value(forKey: "userAgent") as? String ?? "Mozilla/5.0"
        webView.customUserAgent = baseUA + " ZMManagerApp/1.0"

        refreshControl.addTarget(self, action: #selector(handleRefresh), for: .valueChanged)
        webView.scrollView.refreshControl = refreshControl

        view.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
        ])

        loadSavedServer()
    }

    private func savedServerURL() -> String {
        let raw = UserDefaults.standard.string(forKey: Self.serverURLKey)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return raw.isEmpty ? Self.defaultServerURL : raw
    }

    private func loadSavedServer() {
        let raw = savedServerURL()
        if let url = URL(string: raw) {
            webView.load(URLRequest(url: url))
        }
    }

    @objc private func handleRefresh() {
        webView.reload()
    }

    // MARK: - WKScriptMessageHandler

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        if message.name == "zmOpenExternal", let raw = message.body as? String, let url = URL(string: raw) {
            UIApplication.shared.open(url)
        } else if message.name == "zmSetServerUrl", let raw = message.body as? String {
            let clean = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            if !clean.isEmpty {
                UserDefaults.standard.set(clean, forKey: Self.serverURLKey)
                loadSavedServer()
            }
        }
    }

    // MARK: - WKNavigationDelegate

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        refreshControl.endRefreshing()
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        refreshControl.endRefreshing()
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        refreshControl.endRefreshing()
        let alert = UIAlertController(
            title: "Không thể kết nối máy chủ",
            message: error.localizedDescription,
            preferredStyle: .alert
        )
        alert.addTextField { tf in
            tf.text = self.savedServerURL()
            tf.placeholder = Self.defaultServerURL
            tf.keyboardType = .URL
            tf.autocapitalizationType = .none
        }
        alert.addAction(UIAlertAction(title: "Thử lại", style: .default) { _ in
            if let text = alert.textFields?.first?.text?.trimmingCharacters(in: .whitespacesAndNewlines),
               !text.isEmpty {
                UserDefaults.standard.set(text, forKey: Self.serverURLKey)
            }
            self.loadSavedServer()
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
