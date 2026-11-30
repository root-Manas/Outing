package com.outing

import android.app.NotificationManager
import android.content.Context
import android.os.Build
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import java.util.UUID

class PushRegistrationPackage : ReactPackage {
    override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
        listOf(PushRegistrationModule(context))

    override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
        emptyList()
}

class PushRegistrationModule(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {
    override fun getName() = "OutingPush"

    private val installId by lazy {
        val prefs = context.getSharedPreferences("outing_push", Context.MODE_PRIVATE)
        prefs.getString("install_id", null) ?: UUID.randomUUID().toString().also {
            prefs.edit().putString("install_id", it).apply()
        }
    }

    @ReactMethod
    fun getInstallId(promise: Promise) = promise.resolve(installId)

    @ReactMethod
    fun getRegistration(prompt: Boolean, promise: Promise) {
        OutingMessagingService.createChannel(context)
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channelDisabled = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            manager.getNotificationChannel(OutingMessagingService.channelId)?.importance == NotificationManager.IMPORTANCE_NONE
        if (!manager.areNotificationsEnabled() || channelDisabled) {
            promise.resolve(null)
            return
        }
        if (FirebaseApp.getApps(context).isEmpty()) {
            promise.reject("unconfigured", "Firebase is not configured for this build.")
            return
        }
        FirebaseMessaging.getInstance().token.addOnCompleteListener { result ->
            if (result.isSuccessful) {
                promise.resolve(Arguments.createMap().apply {
                    putString("token", result.result)
                    putString("environment", "fcm")
                })
            } else {
                promise.reject("registration_failed", "Could not register with Firebase.", result.exception)
            }
        }
    }
}
