// Recherche de villes : Photon (géocodeur OpenStreetMap de Komoot), sans clé ni compte, fait pour l'autocomplétion
const LAYERS = ['city', 'locality', 'district', 'county', 'state']

// strict : une panne lève une erreur au lieu de ressembler à « aucun résultat »
export const searchPlaces = async (q, signal, { layers = LAYERS, strict = false } = {}) => {
  const res = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=5&lang=en${layers.map((l) => `&layer=${l}`).join('')}`, { signal })
  if (!res.ok) {
    if (strict) throw new Error(`HTTP ${res.status}`)
    return []
  }
  const { features = [] } = await res.json()
  const seen = new Set()
  return features
    .map(({ geometry, properties: p }) => {
      // extent : [ouest, nord, est, sud]
      const [w, n, e, s] = p.extent || []
      return {
        key: `${p.osm_type}${p.osm_id}`,
        label: `${p.name}|${p.state}|${p.country}`,
        name: p.name,
        context: [p.state !== p.name && p.state, p.country].filter(Boolean).join(', '),
        country: p.country,
        center: [geometry.coordinates[1], geometry.coordinates[0]],
        bounds: p.extent ? [[s, w], [n, e]] : null,
      }
    })
    // même nom au même endroit (la ville puis son agglomération) : on garde le premier, la ville
    .filter((p) => p.name && !seen.has(p.label) && seen.add(p.label))
}
