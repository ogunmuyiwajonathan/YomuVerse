package uy.kohesive.injekt

import uy.kohesive.injekt.api.InjektScope
import java.lang.reflect.ParameterizedType
import java.lang.reflect.Type
import java.util.concurrent.ConcurrentHashMap

/** Host-side registry backing the injekt calls the extensions make. */
object Injekt : InjektScope {

    private val singletons = ConcurrentHashMap<Class<*>, Any>()

    fun <T : Any> addSingleton(clazz: Class<T>, instance: T) {
        singletons[clazz] = instance
    }

    inline fun <reified T : Any> addSingleton(instance: T) = addSingleton(T::class.java, instance)

    override fun getInstance(type: Type): Any {
        val clazz = when (type) {
            is Class<*> -> type
            is ParameterizedType -> type.rawType as Class<*>
            else -> error("Unsupported type: $type")
        }
        return singletons[clazz] ?: error("No instance registered for ${clazz.name}")
    }
}

fun getInjekt(): InjektScope = Injekt

@Suppress("unused")
inline fun <reified T : Any> injectLazy(): Lazy<T> = lazy { Injekt.getInstance(T::class.java) as T }
