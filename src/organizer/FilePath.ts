export function samePath(left: string, right: string): boolean {
  const normalize = (path: string) =>
    path.replace(/[\\/]+$/, "").replace(/\\/g, "/").toLocaleLowerCase();
  return normalize(left) === normalize(right);
}
