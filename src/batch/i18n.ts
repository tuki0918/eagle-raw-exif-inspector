/** `batch.*` message with `{token}` substitution; numbers get thousands separators. */
export const t = (key: string, values: Record<string, string | number> = {}) =>
  i18next.t(`batch.${key}`).replace(/\{(\w+)\}/g, (token, name: string) => {
    const value = values[name];
    if (value === undefined) return token;
    return typeof value === "number" ? value.toLocaleString() : value;
  });
