package com.outing

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowInsets
import com.facebook.react.ReactActivity
import com.swmansion.rnscreens.fragment.restoration.RNScreensFragmentFactory
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {

  private fun routePush(intent: Intent?) {
    if (intent == null || !(intent.hasExtra("notification_id") || intent.hasExtra("kind")
        || intent.action == OutingMessagingService.openNotification)) return
    val id = intent.getStringExtra("notification_id")?.toLongOrNull()?.takeIf { it > 0 }
    val route = Uri.Builder().scheme("outing").authority("notifications")
    if (id != null) route.appendPath(id.toString())
    intent.action = Intent.ACTION_VIEW
    intent.data = route.build()
  }

  override fun onNewIntent(intent: Intent) {
    routePush(intent)
    setIntent(intent)
    super.onNewIntent(intent)
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    routePush(intent)
    setTheme(R.style.AppTheme)
    supportFragmentManager.fragmentFactory = RNScreensFragmentFactory()
    super.onCreate(savedInstanceState)
  }

  override fun onPostCreate(savedInstanceState: Bundle?) {
    super.onPostCreate(savedInstanceState)
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return
    val content = findViewById<View>(android.R.id.content)
    val position = IntArray(2)
    fun fitIme(insets: WindowInsets) {
      val ime = insets.getInsets(WindowInsets.Type.ime()).bottom
      content.getLocationOnScreen(position)
      val keyboardTop = windowManager.currentWindowMetrics.bounds.bottom - ime
      val overlap = if (ime == 0) 0 else (position[1] + content.height - keyboardTop).coerceAtLeast(0)
      if (content.paddingBottom != overlap) {
        content.setPadding(content.paddingLeft, content.paddingTop, content.paddingRight, overlap)
      }
    }
    content.setOnApplyWindowInsetsListener { view, insets ->
      fitIme(insets)
      view.onApplyWindowInsets(insets)
    }
    content.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ ->
      content.rootWindowInsets?.let(::fitIme)
    }
    content.requestApplyInsets()
  }

  override fun getMainComponentName(): String = "Outing"

  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)
}


