// Keep the largest reviewed crop for zoom. A nearby larger candidate can
// cover the 1056 px slot without dropping detail or changing smaller slots.
export function useGallerySize(edge, maximum) {
  return !(edge === 1056 && maximum > 1056 && maximum <= 1200);
}
