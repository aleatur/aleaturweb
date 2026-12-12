// Keep each approval tied to both the catalog ID and the exact Sheets reference.
export function reviewedImageLookup(records) {
  const byId = new Map(records);
  return (product) => {
    const record = byId.get(product?.id);
    return record && product.olfactoryReference === record.reference ? record : null;
  };
}
