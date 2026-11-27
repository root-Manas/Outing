package com.outing

import android.graphics.*
import android.media.*
import android.net.Uri
import android.os.Build
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager
import java.io.File
import java.nio.ByteBuffer
import java.util.concurrent.Executors

class PostMediaPackage : ReactPackage {
    override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = listOf(PostMedia(context))
    override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}

class PostMedia(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    private val io = Executors.newSingleThreadExecutor()
    private val directory get() = File(context.cacheDir, "outing-post-media")
    override fun getName() = "OutingPostMedia"

    @ReactMethod
    fun prepare(source: String, kind: String, filter: String, promise: Promise) {
        if (filter != "Original") { promise.reject("MEDIA_EXPORT", "Use the photo editor for filters."); return }
        export(source, kind, null, 1600, null, promise)
    }

    @ReactMethod
    fun preview(source: String, kind: String, promise: Promise) {
        export(source, if (kind == "video") "poster" else "image", null, 640, null, promise)
    }

    @ReactMethod
    fun edit(source: String, filter: ReadableArray, x: Double, y: Double, width: Double, height: Double, thumbnail: Boolean, promise: Promise) {
        export(source, "image", filter, if (thumbnail) 144 else 1600, RectF(x.toFloat(), y.toFloat(), (x+width).toFloat(), (y+height).toFloat()), promise)
    }

    private fun export(source: String, kind: String, filter: ReadableArray?, maxDimension: Int, region: RectF?, promise: Promise) {
        io.execute {
            var output: File? = null
            try {
                val dir = directory.apply { mkdirs() }
                dir.listFiles()?.filter { it.lastModified() < System.currentTimeMillis() - 86400000 }?.forEach { it.delete() }
                val uri = Uri.parse(source)
                require(uri.scheme in listOf("file", "content"))
                output = File.createTempFile("post-", if (kind == "video") ".mp4" else ".jpg", dir)
                when (kind) {
                    "image" -> photo(uri, filter, output, maxDimension, region)
                    "poster" -> poster(uri, output, maxDimension)
                    else -> video(uri, output)
                }
                promise.resolve(Uri.fromFile(output).toString())
            } catch (error: Exception) {
                output?.delete()
                promise.reject("MEDIA_EXPORT", "This file could not be prepared.", error)
            }
        }
    }

    @ReactMethod
    fun discard(value: String) {
        val path = Uri.parse(value).path ?: return
        val file = File(path)
        if (file.parentFile == directory) file.delete()
    }

    private fun photo(uri: Uri, filter: ReadableArray?, output: File, maxDimension: Int, region: RectF?) {
        val resolver = context.contentResolver
        val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        resolver.openInputStream(uri)!!.use { BitmapFactory.decodeStream(it, null, opts) }
        require(opts.outWidth > 0 && opts.outHeight > 0)
        val largest = maxOf(opts.outWidth, opts.outHeight)
        var sample = 1
        while (largest / sample > maxDimension * 2) sample *= 2
        opts.inJustDecodeBounds = false
        opts.inSampleSize = sample
        val source = resolver.openInputStream(uri)!!.use { BitmapFactory.decodeStream(it, null, opts) } ?: error("Invalid image")
        try {
            val orientation = resolver.openInputStream(uri)!!.use {
                ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1)
            }
            val transform = Matrix()
            when (orientation) {
                2 -> transform.setScale(-1f, 1f)
                3 -> transform.setRotate(180f)
                4 -> transform.setScale(1f, -1f)
                5, 6 -> transform.setRotate(90f)
                7, 8 -> transform.setRotate(-90f)
            }
            if (orientation == 5 || orientation == 7) transform.postScale(-1f, 1f)
            val scale = minOf(1f, maxDimension.toFloat() / maxOf(source.width, source.height))
            transform.postScale(scale, scale)
            val bounds = RectF(0f, 0f, source.width.toFloat(), source.height.toFloat())
            transform.mapRect(bounds)
            transform.postTranslate(-bounds.left, -bounds.top)
            val result = Bitmap.createBitmap(maxOf(1, Math.round(bounds.width())), maxOf(1, Math.round(bounds.height())), Bitmap.Config.ARGB_8888)
            try {
                val paint = Paint(Paint.FILTER_BITMAP_FLAG)
                if (filter != null) {
                    require(filter.size() == 12) { "Invalid color matrix" }
                    val matrix = ColorMatrix()
                    for (row in 0..2) {
                        for (column in 0..2) matrix.array[row * 5 + column] = filter.getDouble(row * 4 + column).toFloat()
                        matrix.array[row * 5 + 4] = filter.getDouble(row * 4 + 3).toFloat()
                    }
                    paint.colorFilter = ColorMatrixColorFilter(matrix)
                }
                Canvas(result).apply { drawColor(Color.WHITE); drawBitmap(source, transform, paint) }
                val cropped = if (region == null) result else {
                    val left = (region.left * result.width).toInt().coerceIn(0, result.width - 1)
                    val top = (region.top * result.height).toInt().coerceIn(0, result.height - 1)
                    val right = Math.round(region.right * result.width).coerceIn(left + 1, result.width)
                    val bottom = Math.round(region.bottom * result.height).coerceIn(top + 1, result.height)
                    Bitmap.createBitmap(result, left, top, right-left, bottom-top)
                }
                try { output.outputStream().use { require(cropped.compress(Bitmap.CompressFormat.JPEG, 86, it)) } }
                finally { if (cropped !== result) cropped.recycle() }
            } finally { result.recycle() }
        } finally { source.recycle() }
    }

    // Copy only audio/video tracks. Camera location tags and timed metadata are omitted.
    private fun poster(uri: Uri, output: File, dimension: Int) {
        // Older devices fall back to the original video without allocating a full-resolution frame.
        require(Build.VERSION.SDK_INT >= 27)
        val retriever = MediaMetadataRetriever()
        try {
            retriever.setDataSource(context, uri)
            val frame = requireNotNull(retriever.getScaledFrameAtTime(0, MediaMetadataRetriever.OPTION_CLOSEST_SYNC, dimension, dimension))
            try {
                output.outputStream().use { require(frame.compress(Bitmap.CompressFormat.JPEG, 80, it)) }
            } finally { frame.recycle() }
        } finally { retriever.release() }
    }

    private fun video(uri: Uri, output: File) {
        val extractor = MediaExtractor()
        try {
            extractor.setDataSource(context, uri, null)
            val muxer = MediaMuxer(output.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            try {
                val tracks = mutableMapOf<Int, Int>()
                var capacity = 2 * 1024 * 1024
                var hasVideo = false
                for (index in 0 until extractor.trackCount) {
                    val format = extractor.getTrackFormat(index)
                    val mime = format.getString(MediaFormat.KEY_MIME) ?: continue
                    if (!mime.startsWith("video/") && !mime.startsWith("audio/")) continue
                    if (mime.startsWith("video/")) {
                        hasVideo = true
                        if (format.containsKey(MediaFormat.KEY_ROTATION)) muxer.setOrientationHint(format.getInteger(MediaFormat.KEY_ROTATION))
                    }
                    if (format.containsKey(MediaFormat.KEY_MAX_INPUT_SIZE)) capacity = maxOf(capacity, format.getInteger(MediaFormat.KEY_MAX_INPUT_SIZE))
                    tracks[index] = muxer.addTrack(format)
                    extractor.selectTrack(index)
                }
                require(hasVideo)
                muxer.start()
                var buffer = ByteBuffer.allocateDirect(capacity.coerceAtMost(32 * 1024 * 1024))
                val info = MediaCodec.BufferInfo()
                while (extractor.sampleTrackIndex >= 0) {
                    if (Build.VERSION.SDK_INT >= 28 && extractor.sampleSize > buffer.capacity()) {
                        require(extractor.sampleSize <= 32L * 1024 * 1024)
                        buffer = ByteBuffer.allocateDirect(extractor.sampleSize.toInt())
                    }
                    buffer.clear()
                    val size = extractor.readSampleData(buffer, 0)
                    if (size < 0) break
                    val flags = if (extractor.sampleFlags and MediaExtractor.SAMPLE_FLAG_SYNC != 0) MediaCodec.BUFFER_FLAG_KEY_FRAME else 0
                    info.set(0, size, extractor.sampleTime, flags)
                    muxer.writeSampleData(tracks.getValue(extractor.sampleTrackIndex), buffer, info)
                    extractor.advance()
                }
                muxer.stop()
            } finally { muxer.release() }
        } finally { extractor.release() }
    }
}
