package com.outing

import android.location.Geocoder
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager
import java.util.concurrent.Executors

class VenueSearchPackage : ReactPackage {
    override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = listOf(VenueSearch(context))
    override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}

class VenueSearch(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    private val executor = Executors.newSingleThreadExecutor()
    override fun getName() = "OutingVenueSearch"

    @Suppress("DEPRECATION")
    @ReactMethod
    fun search(query: String, promise: Promise) {
        executor.execute {
            try {
                val results = Arguments.createArray()
                if (Geocoder.isPresent()) {
                    for (place in Geocoder(context).getFromLocationName(query, 4).orEmpty()) {
                        val label = place.getAddressLine(0) ?: continue
                        if (!place.hasLatitude() || !place.hasLongitude()) continue
                        results.pushMap(Arguments.createMap().apply {
                            putString("label", label)
                            putDouble("latitude", place.latitude)
                            putDouble("longitude", place.longitude)
                        })
                    }
                }
                promise.resolve(results)
            } catch (error: Exception) {
                promise.reject("VENUE_LOOKUP", error)
            }
        }
    }

    override fun invalidate() {
        executor.shutdownNow()
        super.invalidate()
    }
}
