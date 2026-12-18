export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Polygon extends PolygonDraft {
  readonly id: number;
}

export interface PolygonDraft {
  readonly name: string;
  readonly points: readonly Point[];
}
