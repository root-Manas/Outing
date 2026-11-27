package com.outing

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

  override fun onCreate(savedInstanceState: Bundle?) {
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
      // adjustResize may have moved the root already. Apply only the remaining overlap.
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

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "Outing"

  /**
   * Returns the instance of the [ReactActivityDelegate]. We use [DefaultReactActivityDelegate]
   * which allows you to enable New Architecture with a single boolean flags [fabricEnabled]
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)
}


