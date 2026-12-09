export async function resolve(specifier, context, nextResolve) {
  // api/ 코드는 ESM 규칙에 맞춰 '.js'로 import하므로 테스트에서는 .ts로 매핑한다.
  if (specifier.startsWith('.') && specifier.endsWith('.js')) {
    try {
      return await nextResolve(specifier.replace(/\.js$/, '.ts'), context);
    } catch {
      // 폴백
    }
  }
  if (specifier.startsWith('.') && !/\.\w+$/.test(specifier)) {
    try {
      return await nextResolve(`${specifier}.ts`, context);
    } catch {
      // 폴백: 원래 지정자로 시도
    }
  }
  return nextResolve(specifier, context);
}
