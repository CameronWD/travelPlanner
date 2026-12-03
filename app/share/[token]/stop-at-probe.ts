export function stopAtProbe(boxes: { id: string; top: number; bottom: number }[], probeY: number): string | null {
  const inside = boxes.find((b) => b.top <= probeY && probeY < b.bottom);
  if (inside) return inside.id;
  return boxes.findLast((b) => b.top <= probeY)?.id ?? null;
}
