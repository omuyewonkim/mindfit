export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('.') && !/\.\w+$/.test(specifier)) {
    try {
      return await nextResolve(`${specifier}.ts`, context);
    } catch {
      // 폴백: 원래 지정자로 시도
    }
  }
  return nextResolve(specifier, context);
}
