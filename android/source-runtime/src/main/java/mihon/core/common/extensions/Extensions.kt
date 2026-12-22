package mihon.core.common.extensions

import kotlinx.serialization.json.JsonObject

/** The Mihon source-api files import EMPTY for an empty memo; same value here. */
@Suppress("unused")
val EMPTY: JsonObject = JsonObject(emptyMap())
