package com.zm.manager

import android.annotation.SuppressLint
import android.app.AlertDialog
import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.os.Environment
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var swipeRefresh: SwipeRefreshLayout
    private lateinit var progressBar: ProgressBar
    private lateinit var splashOverlay: LinearLayout
    private var fileUploadCallback: ValueCallback<Array<Uri>>? = null

    private val filePickerLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val callback = fileUploadCallback
        fileUploadCallback = null
        if (callback == null) return@registerForActivityResult
        val data = result.data
        val uris = when {
            result.resultCode != RESULT_OK || data == null -> null
            data.clipData != null -> Array(data.clipData!!.itemCount) { i ->
                data.clipData!!.getItemAt(i).uri
            }
            data.data != null -> arrayOf(data.data!!)
            else -> null
        }
        callback.onReceiveValue(uris)
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val root = FrameLayout(this)
        swipeRefresh = SwipeRefreshLayout(this)
        webView = WebView(this)
        swipeRefresh.addView(webView)
        root.addView(swipeRefresh, FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ))

        progressBar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100
            visibility = View.GONE
            progressDrawable.setTint(Color.parseColor("#186B4B"))
        }
        val dp2 = (2 * resources.displayMetrics.density).toInt().coerceAtLeast(2)
        root.addView(progressBar, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp2, Gravity.TOP))

        splashOverlay = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#F6F8F7"))
            addView(TextView(this@MainActivity).apply {
                text = "ZM Manager"
                textSize = 22f
                setTextColor(Color.parseColor("#186B4B"))
                setPadding(0, 0, 0, 24)
                gravity = Gravity.CENTER
            })
            addView(ProgressBar(this@MainActivity).apply {
                indeterminateDrawable.setTint(Color.parseColor("#186B4B"))
            })
        }
        root.addView(splashOverlay, FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ))
        setContentView(root)

        swipeRefresh.setOnRefreshListener { webView.reload() }

        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(webView, true)

        @Suppress("DEPRECATION")
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = true
            useWideViewPort = true
            loadWithOverviewMode = true
            builtInZoomControls = false
            displayZoomControls = false
            cacheMode = WebSettings.LOAD_DEFAULT
            setRenderPriority(WebSettings.RenderPriority.HIGH)
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            userAgentString = userAgentString.replace("; wv", "") + " ZMManagerApp/1.0"
        }

        webView.addJavascriptInterface(AndroidBridge(), "zmAndroid")

        webView.setDownloadListener { url, userAgent, contentDisposition, mimeType, _ ->
            try {
                val request = DownloadManager.Request(Uri.parse(url))
                request.setMimeType(mimeType)
                request.addRequestHeader("User-Agent", userAgent)
                val cookies = CookieManager.getInstance().getCookie(url)
                if (!cookies.isNullOrEmpty()) {
                    request.addRequestHeader("Cookie", cookies)
                }
                val fileName = URLUtil.guessFileName(url, contentDisposition, mimeType)
                request.setTitle(fileName)
                request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName)
                val dm = getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
                dm.enqueue(request)
                Toast.makeText(this, "Đang tải $fileName…", Toast.LENGTH_SHORT).show()
            } catch (_: Exception) {
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                progressBar.progress = newProgress
                progressBar.visibility = if (newProgress in 1..99) View.VISIBLE else View.GONE
            }

            override fun onShowFileChooser(
                view: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                fileUploadCallback?.onReceiveValue(null)
                fileUploadCallback = filePathCallback
                return try {
                    val intent = fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "*/*"
                    }
                    filePickerLauncher.launch(intent)
                    true
                } catch (_: Exception) {
                    fileUploadCallback = null
                    false
                }
            }
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val uri = request?.url ?: return false
                val scheme = uri.scheme?.lowercase() ?: ""
                if (scheme == "http" || scheme == "https") return false
                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                    true
                } catch (_: Exception) {
                    false
                }
            }

            override fun onPageCommitVisible(view: WebView?, url: String?) {
                super.onPageCommitVisible(view, url)
                hideSplash()
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                hideSplash()
                swipeRefresh.isRefreshing = false
                CookieManager.getInstance().flush()
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame == true) {
                    hideSplash()
                    swipeRefresh.isRefreshing = false
                    showConnectionErrorDialog(error?.description?.toString() ?: "Không thể kết nối máy chủ")
                }
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) webView.goBack() else finish()
            }
        })

        val targetUrl = getServerUrl()
        prewarmConnection(targetUrl)

        if (isBiometricEnabled()) {
            authenticateAndLoad(targetUrl)
        } else {
            webView.loadUrl(targetUrl)
        }
    }

    private fun hideSplash() {
        if (splashOverlay.visibility != View.VISIBLE) return
        splashOverlay.animate()
            .alpha(0f)
            .setDuration(150)
            .withEndAction { splashOverlay.visibility = View.GONE }
            .start()
    }

    private fun prewarmConnection(targetUrl: String) {
        thread(isDaemon = true) {
            try {
                val conn = URL(targetUrl).openConnection() as HttpURLConnection
                conn.requestMethod = "HEAD"
                conn.connectTimeout = 5000
                conn.readTimeout = 5000
                conn.responseCode
                conn.disconnect()
            } catch (_: Exception) {
            }
        }
    }

    private fun isBiometricEnabled(): Boolean =
        getSharedPreferences("zm_manager", Context.MODE_PRIVATE).getBoolean("biometric_lock", false)

    private fun setBiometricEnabled(enabled: Boolean) {
        getSharedPreferences("zm_manager", Context.MODE_PRIVATE)
            .edit().putBoolean("biometric_lock", enabled).apply()
    }

    private fun authenticateAndLoad(targetUrl: String) {
        val manager = BiometricManager.from(this)
        val authenticators = BiometricManager.Authenticators.BIOMETRIC_WEAK or BiometricManager.Authenticators.DEVICE_CREDENTIAL
        if (manager.canAuthenticate(authenticators) != BiometricManager.BIOMETRIC_SUCCESS) {
            webView.loadUrl(targetUrl)
            return
        }
        val prompt = BiometricPrompt(
            this,
            ContextCompat.getMainExecutor(this),
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    webView.loadUrl(targetUrl)
                }

                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    finish()
                }
            }
        )
        val info = BiometricPrompt.PromptInfo.Builder()
            .setTitle("Mở khóa ZM Manager")
            .setSubtitle("Xác thực để truy cập máy chủ VPS & MongoDB")
            .setAllowedAuthenticators(authenticators)
            .build()
        prompt.authenticate(info)
    }

    private fun showConnectionErrorDialog(msg: String) {
        if (isFinishing) return
        AlertDialog.Builder(this)
            .setTitle("Không thể kết nối máy chủ")
            .setMessage(msg)
            .setPositiveButton("Thử lại") { _, _ -> webView.reload() }
            .setNeutralButton("Đổi máy chủ…") { _, _ -> promptServerUrl() }
            .setNegativeButton("Đóng", null)
            .show()
    }

    private fun getServerUrl(): String {
        val prefs = getSharedPreferences("zm_manager", Context.MODE_PRIVATE)
        return prefs.getString("server_url", DEFAULT_SERVER_URL) ?: DEFAULT_SERVER_URL
    }

    private fun saveServerUrl(raw: String) {
        var url = raw.trim().trimEnd('/')
        if (url.isNotEmpty() && !url.startsWith("http://") && !url.startsWith("https://")) {
            url = "https://$url"
        }
        if (url.isEmpty()) url = DEFAULT_SERVER_URL
        getSharedPreferences("zm_manager", Context.MODE_PRIVATE)
            .edit()
            .putString("server_url", url)
            .apply()
        runOnUiThread {
            prewarmConnection(url)
            webView.loadUrl(url)
        }
    }

    private fun promptServerUrl() {
        runOnUiThread {
            val input = EditText(this).apply {
                setText(getServerUrl())
                hint = DEFAULT_SERVER_URL
            }
            AlertDialog.Builder(this)
                .setTitle("Máy chủ ZM Manager")
                .setMessage("Nhập địa chỉ máy chủ web:")
                .setView(input)
                .setPositiveButton("Kết nối") { _, _ ->
                    saveServerUrl(input.text.toString())
                }
                .setNegativeButton("Hủy", null)
                .setNeutralButton("Mặc định") { _, _ ->
                    saveServerUrl(DEFAULT_SERVER_URL)
                }
                .show()
        }
    }

    private fun openNativeSettings() {
        runOnUiThread {
            val bioOn = isBiometricEnabled()
            val items = arrayOf(
                "Đổi máy chủ (${getServerUrl()})",
                if (bioOn) "Tắt khóa vân tay / khuôn mặt" else "Bật khóa vân tay / khuôn mặt",
                "Tải lại trang"
            )
            AlertDialog.Builder(this)
                .setTitle("ZM Manager · Cài đặt gốc")
                .setItems(items) { _, which ->
                    when (which) {
                        0 -> promptServerUrl()
                        1 -> {
                            setBiometricEnabled(!bioOn)
                            Toast.makeText(this, if (!bioOn) "Đã bật khóa sinh trắc học" else "Đã tắt khóa sinh trắc học", Toast.LENGTH_SHORT).show()
                        }
                        2 -> webView.reload()
                    }
                }
                .setNegativeButton("Đóng", null)
                .show()
        }
    }

    inner class AndroidBridge {
        @JavascriptInterface
        fun changeServer() = promptServerUrl()

        @JavascriptInterface
        fun openNativeSettings() = this@MainActivity.openNativeSettings()

        @JavascriptInterface
        fun getServerUrl(): String = this@MainActivity.getServerUrl()

        @JavascriptInterface
        fun openExternal(url: String): Boolean {
            return try {
                var uri = Uri.parse(url)
                val scheme = uri.scheme?.lowercase() ?: ""
                if (scheme != "http" && scheme != "https") return false
                if (uri.path?.contains("/api/auth/google/login") == true && uri.getQueryParameter("callback_scheme") == null) {
                    uri = uri.buildUpon().appendQueryParameter("callback_scheme", "zmmanager").build()
                }
                startActivity(Intent(Intent.ACTION_VIEW, uri))
                true
            } catch (_: Exception) {
                false
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
    }

    companion object {
        private const val DEFAULT_SERVER_URL = "https://vm.zivofly.com"
    }
}
