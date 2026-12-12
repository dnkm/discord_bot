/** Tidy up markdown (aligns tables, normalizes lists and spacing). Prettier is loaded on first use. */
export async function formatMarkdown(text: string): Promise<string> {
  const [prettier, markdown] = await Promise.all([
    import("prettier/standalone"),
    import("prettier/plugins/markdown"),
  ]);
  return prettier.format(text, {
    parser: "markdown",
    plugins: [markdown],
    proseWrap: "preserve",
  });
}
