import SwiftUI

private struct WebContainerView: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> WebViewController {
        WebViewController()
    }

    func updateUIViewController(_ uiViewController: WebViewController, context: Context) {}
}

@main
struct ZMManagerApp: App {
    init() {
        URLCache.shared = URLCache(
            memoryCapacity: 50 * 1024 * 1024,
            diskCapacity: 200 * 1024 * 1024,
            diskPath: "zm_web_cache"
        )
    }

    var body: some Scene {
        WindowGroup {
            WebContainerView()
                .ignoresSafeArea(.container, edges: .bottom)
        }
    }
}
