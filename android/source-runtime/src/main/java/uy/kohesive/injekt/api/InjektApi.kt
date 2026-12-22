package uy.kohesive.injekt.api

import java.lang.reflect.ParameterizedType
import java.lang.reflect.Type

/** Minimal stand-in for injekt's injection scope, as called by the extensions. */
interface InjektFactory {
    fun getInstance(type: Type): Any
}

interface InjektScope : InjektFactory

/**
 * Extensions write `object : FullTypeReference<SomeType>() {}` and pass `getType()`
 * to [InjektFactory.getInstance]. The parameterized superclass gives the type.
 */
open class FullTypeReference<T> {
    open fun getType(): Type {
        val superType = javaClass.genericSuperclass
        if (superType is ParameterizedType) {
            when (val arg = superType.actualTypeArguments.firstOrNull()) {
                is Class<*> -> return arg
                is ParameterizedType -> (arg.rawType as? Class<*>)?.let { return it }
            }
        }
        return Any::class.java
    }
}

inline fun <reified T : Any> InjektScope.get(): T = getInstance(T::class.java) as T
