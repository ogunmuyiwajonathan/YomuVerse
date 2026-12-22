package app.yomuverse.android.widgets

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.util.Log
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.action.Action
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.provideContent
import androidx.glance.appwidget.updateAll
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import app.yomuverse.android.MainActivity
import app.yomuverse.source.NewChapterRow
import app.yomuverse.source.RecentRow
import app.yomuverse.source.YomuStore
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private val BG = Color(0xFF050B1F)
private val SURFACE = Color(0xFF0B1533)
private val RAISED = Color(0xFF111D42)
private val ACCENT = Color(0xFF2EA8FF)
private val TEXT = Color(0xFFFFFFFF)
private val MUTED = Color(0xFF9FB0D8)
private val SUBTLE = Color(0xFF6F82AD)

private fun bg() = ColorProvider(BG)
private fun surface() = ColorProvider(SURFACE)
private fun raised() = ColorProvider(RAISED)
private fun accent() = ColorProvider(ACCENT)
private fun textColor() = ColorProvider(TEXT)
private fun mutedColor() = ColorProvider(MUTED)
private fun subtleColor() = ColorProvider(SUBTLE)

private fun open(link: String): Action {
    val context = YomuWidgets.appContext ?: return actionStartActivity(Intent(Intent.ACTION_VIEW))
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(link), context, MainActivity::class.java).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    }
    return actionStartActivity(intent)
}

/** Refreshes every YomuVerse widget after the store changes. */
object YomuWidgets {
    private const val TAG = "YomuWidgets"
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var pending: Job? = null

    @Volatile
    internal var appContext: Context? = null

    /** Coalesces bursts of store writes (a download saves a row per page) into one refresh. */
    fun refresh(context: Context) {
        val app = context.applicationContext
        appContext = app
        synchronized(this) {
            pending?.cancel()
            pending = scope.launch {
                delay(700)
                refreshAll(app)
            }
        }
    }

    suspend fun refreshAll(context: Context) {
        val app = context.applicationContext
        appContext = app
        for (widget in listOf(LatestUpdatesWidget(), ContinueReadingWidget(), NewCountWidget())) {
            try {
                widget.updateAll(app)
            } catch (t: Throwable) {
                Log.w(TAG, "Widget refresh failed", t)
            }
        }
    }
}

/** Shared frame: dark card with a tappable header. */
@Composable
private fun Frame(title: String, link: String, content: @Composable () -> Unit) {
    Column(
        modifier = GlanceModifier
            .fillMaxSize()
            .background(bg())
            .padding(10.dp),
    ) {
        Row(
            modifier = GlanceModifier.fillMaxWidth().clickable(open(link)),
            verticalAlignment = Alignment.Vertical.CenterVertically,
        ) {
            Text(
                text = title,
                style = TextStyle(color = accent(), fontSize = 13.sp, fontWeight = FontWeight.Bold),
                maxLines = 1,
            )
            Spacer(modifier = GlanceModifier.defaultWeight())
            Text(
                text = "YomuVerse",
                style = TextStyle(color = subtleColor(), fontSize = 10.sp),
                maxLines = 1,
            )
        }
        Spacer(modifier = GlanceModifier.height(6.dp))
        content()
    }
}

@Composable
private fun RowLine(title: String, subtitle: String, link: String) {
    Column(
        modifier = GlanceModifier
            .fillMaxWidth()
            .background(surface())
            .padding(horizontal = 8.dp, vertical = 5.dp)
            .clickable(open(link)),
    ) {
        Text(
            text = title,
            style = TextStyle(color = textColor(), fontSize = 12.sp, fontWeight = FontWeight.Medium),
            maxLines = 1,
        )
        if (subtitle.isNotEmpty()) {
            Text(text = subtitle, style = TextStyle(color = mutedColor(), fontSize = 11.sp), maxLines = 1)
        }
    }
}

@Composable
private fun EmptyLine(message: String) {
    Column(
        modifier = GlanceModifier.fillMaxWidth().padding(vertical = 8.dp),
        horizontalAlignment = Alignment.Horizontal.CenterHorizontally,
    ) {
        Text(text = message, style = TextStyle(color = mutedColor(), fontSize = 12.sp), maxLines = 2)
    }
}

/** Home-screen widget: the newest chapters found for titles in the library. */
class LatestUpdatesWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val rows = withContext(Dispatchers.IO) {
            try {
                YomuStore.get(context).latestUpdates(4)
            } catch (t: Throwable) {
                Log.w("YomuWidgets", "Could not read latest updates", t)
                emptyList()
            }
        }
        provideContent {
            Frame(title = "Latest updates", link = "yomuverse://updates") {
                if (rows.isEmpty()) {
                    EmptyLine("No new chapters yet. Updates appear here after a check.")
                } else {
                    Column(modifier = GlanceModifier.fillMaxWidth()) {
                        rows.forEachIndexed { index, row ->
                            if (index > 0) Spacer(modifier = GlanceModifier.height(4.dp))
                            UpdateLine(row)
                        }
                    }
                }
            }
        }
    }

    @Composable
    private fun UpdateLine(row: NewChapterRow) {
        RowLine(
            title = row.mangaTitle,
            subtitle = row.chapterName,
            link = "yomuverse://manga/${row.mangaId}",
        )
    }
}

class LatestUpdatesWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = LatestUpdatesWidget()
}

/** Home-screen widget: the last chapters the reader opened, tap to jump back in. */
class ContinueReadingWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val rows = withContext(Dispatchers.IO) {
            try {
                YomuStore.get(context).continueReading(4)
            } catch (t: Throwable) {
                Log.w("YomuWidgets", "Could not read reading history", t)
                emptyList()
            }
        }
        provideContent {
            Frame(title = "Continue reading", link = "yomuverse://updates") {
                if (rows.isEmpty()) {
                    EmptyLine("Nothing in progress yet. Open a chapter and it will show up here.")
                } else {
                    Column(modifier = GlanceModifier.fillMaxWidth()) {
                        rows.forEachIndexed { index, row ->
                            if (index > 0) Spacer(modifier = GlanceModifier.height(4.dp))
                            HistoryLine(row)
                        }
                    }
                }
            }
        }
    }

    @Composable
    private fun HistoryLine(row: RecentRow) {
        RowLine(
            title = row.mangaTitle,
            subtitle = row.chapterName,
            link = "yomuverse://read/${row.mangaId}/${row.chapterId}",
        )
    }
}

class ContinueReadingWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = ContinueReadingWidget()
}

/** Home-screen widget: the number of new chapters waiting to be read. */
class NewCountWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val count = withContext(Dispatchers.IO) {
            try {
                YomuStore.get(context).unseenCount()
            } catch (t: Throwable) {
                Log.w("YomuWidgets", "Could not count new chapters", t)
                -1
            }
        }
        provideContent {
            Column(
                modifier = GlanceModifier
                    .fillMaxSize()
                    .background(bg())
                    .padding(10.dp)
                    .clickable(open("yomuverse://updates")),
                horizontalAlignment = Alignment.Horizontal.CenterHorizontally,
                verticalAlignment = Alignment.Vertical.CenterVertically,
            ) {
                if (count < 0) {
                    Text(text = "—", style = TextStyle(color = mutedColor(), fontSize = 28.sp, fontWeight = FontWeight.Bold))
                    Text(text = "Open YomuVerse", style = TextStyle(color = mutedColor(), fontSize = 11.sp), maxLines = 1)
                } else if (count == 0) {
                    Text(text = "0", style = TextStyle(color = accent(), fontSize = 28.sp, fontWeight = FontWeight.Bold))
                    Text(text = "You're all caught up", style = TextStyle(color = mutedColor(), fontSize = 11.sp), maxLines = 1)
                } else {
                    Row(verticalAlignment = Alignment.Vertical.CenterVertically) {
                        Text(
                            text = count.toString(),
                            style = TextStyle(color = accent(), fontSize = 28.sp, fontWeight = FontWeight.Bold),
                        )
                        Spacer(modifier = GlanceModifier.width(6.dp))
                        Column {
                            Text(
                                text = if (count == 1) "new chapter" else "new chapters",
                                style = TextStyle(color = textColor(), fontSize = 12.sp, fontWeight = FontWeight.Medium),
                                maxLines = 1,
                            )
                            Text(
                                text = "Tap to see updates",
                                style = TextStyle(color = mutedColor(), fontSize = 11.sp),
                                maxLines = 1,
                            )
                        }
                    }
                }
            }
        }
    }
}

class NewCountWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = NewCountWidget()
}
