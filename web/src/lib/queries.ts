// What trip planning reads from Sanity. Shared with ingest/notify.ts, so no imports that only the web app has.
export const COMPLEX_QUERY = `*[_type == "stationComplex"]{
  complexId, name, adaStatus, borough, stopNames, "location": location{lat, lng},
  "lines": lines[]->code
}`

// Only accessible elevators matter for step-free travel.
export const OUTAGE_QUERY = `*[_type == "outage" && status in ["active", "upcoming"]
  && equipment->isAda && equipment->kind == "elevator"]{
  status, startsAt, estimatedReturnAt, reason,
  "equipmentNo": equipment->equipmentNo,
  "isRedundant": equipment->isRedundant,
  "alternativeRoute": equipment->alternativeRoute,
  "complexId": equipment->complex->complexId
}`

export const EQUIPMENT_QUERY = `*[_type == "equipment" && kind == "elevator" && isAda == true]{
  equipmentNo, serving, shortDescription, isRedundant,
  "complexId": complex->complexId,
  "lines": lines[]->code,
  "availability12mo": reliability.availability12mo,
  // The months behind that average: the MTA leaves some blank, and publishes weeks late.
  "recordMonths": count(history[-12..-1][defined(availability24h)]),
  "recordTo": history[-1].month,
  alternativeRoute
}`
