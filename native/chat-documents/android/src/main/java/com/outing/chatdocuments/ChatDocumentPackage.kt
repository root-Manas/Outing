package com.outing.chatdocuments

import android.app.Activity
import android.content.Intent
import android.provider.OpenableColumns
import android.util.Base64
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.util.concurrent.Executors

private const val MAX_BYTES = 8 * 1024 * 1024
private const val PICK_DOCUMENT = 26501
private const val SAVE_DOCUMENT = 26502

class ChatDocumentPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
    listOf(ChatDocuments(context))
  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}

private class ChatDocuments(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  private data class Request(val code: Int, val promise: Promise, val encoded: String?)
  private var pending: Request? = null
  private val io = Executors.newSingleThreadExecutor()
  private val listener = object : BaseActivityEventListener() {
    override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
      val request = pending ?: return
      if (requestCode != request.code) return
      pending = null
      val uri = data?.data
      if (resultCode != Activity.RESULT_OK || uri == null) {
        request.promise.resolve(null)
        return
      }
      io.execute {
        try {
          val resolver = context.contentResolver
          if (requestCode == SAVE_DOCUMENT) {
            val bytes = Base64.decode(requireNotNull(request.encoded), Base64.DEFAULT)
            require(bytes.size <= MAX_BYTES) { "Choose a document up to 8 MB." }
            requireNotNull(resolver.openOutputStream(uri, "wt")).use { it.write(bytes) }
            request.promise.resolve(true)
          } else {
            val name = resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
              if (it.moveToFirst()) it.getString(0) else null
            } ?: "document"
            val bytes = requireNotNull(resolver.openInputStream(uri)).use { readDocument(it) }
            val result = Arguments.createMap().apply {
              putString("name", name)
              putString("base64", Base64.encodeToString(bytes, Base64.NO_WRAP))
            }
            request.promise.resolve(result)
          }
        } catch (error: Exception) {
          request.promise.reject("document_io", error.message ?: "Could not access this document.", error)
        }
      }
    }
  }

  init { context.addActivityEventListener(listener) }
  override fun getName() = "OutingChatDocuments"

  private fun readDocument(input: InputStream): ByteArray {
    val output = ByteArrayOutputStream()
    val buffer = ByteArray(32768)
    while (true) {
      val count = input.read(buffer)
      if (count < 0) break
      require(output.size() + count <= MAX_BYTES) { "Choose a document up to 8 MB." }
      output.write(buffer, 0, count)
    }
    return output.toByteArray()
  }

  private fun launch(code: Int, intent: Intent, encoded: String?, promise: Promise) {
    UiThreadUtil.runOnUiThread {
      val activity = context.currentActivity
      if (activity == null || pending != null) {
        promise.reject("document_busy", "The document picker is unavailable.")
        return@runOnUiThread
      }
      pending = Request(code, promise, encoded)
      try {
        activity.startActivityForResult(intent, code)
      } catch (error: Exception) {
        pending = null
        promise.reject("document_picker", "Could not open the document picker.", error)
      }
    }
  }

  @ReactMethod
  fun pick(promise: Promise) {
    launch(PICK_DOCUMENT, Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = "*/*"
    }, null, promise)
  }

  @ReactMethod
  fun save(name: String, encoded: String, promise: Promise) {
    launch(SAVE_DOCUMENT, Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = "application/octet-stream"
      putExtra(Intent.EXTRA_TITLE, name)
    }, encoded, promise)
  }

  override fun invalidate() {
    context.removeActivityEventListener(listener)
    io.shutdown()
    super.invalidate()
  }
}
