const palette = ['#00BCD4', '#9333EA', '#10B981', '#3B82F6', '#EC4899', '#84CC16'] as const;

export function polygonColor(id: number): string {
  return palette[(id - 1) % palette.length] ?? palette[0];
}
