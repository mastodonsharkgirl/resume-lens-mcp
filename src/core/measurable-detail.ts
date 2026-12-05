// Finite English patterns for an amount, population or work scale. A bare
// number (year, version, numbered project) is deliberately insufficient.
const number = String.raw`(?:\d+(?:[,.]\d+)*\+?|(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion)(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?(?: (?:hundred|thousand|million|billion))?)`;
const units = String.raw`(?:percent|per cent|percentage points?|hours?|minutes?|seconds?|days?|weeks?|months?|years?|teams?|departments?|patients?|pupils?|students?|learners?|people|employees?|staff|colleagues?|volunteers?|users?|customers?|clients?|accounts?|records?|rows?|transactions?|invoices?|orders?|reports?|workshops?|lessons?|branches?|regions?|sites?|locations?|applications?|requests?|tickets?|products?|projects?|dollars?|pounds?|rupees?|euros?)`;
const occupationalUnits = String.raw`(?:apprentices?|participants?|residents?|visitors?|guests?|referrals?|appointments?|calls?|inspections?|audits?|tests?|samples?|specimens?|meals?|servings?|rooms?|beds?|shipments?|deliveries|parcels?|packages?|pallets?|vehicles?|machines?|components?|devices?|circuits?|boards?|panels?|joints?|posters?|properties|premises|stores?|outlets?|events?|files?|documents?|forms?|cases?|repairs?|metres?|meters?|kilometres?|kilometers?|centimetres?|centimeters?|millimetres?|millimeters?|litres?|liters?|kilograms?|tonnes?|kg|km|cm|mm|ml|m) `;
const allUnits = `${units}|${occupationalUnits.trim()}`;
const scale = new RegExp(String.raw`\b${number}(?:\s*%|\s+(?:(?!(?:for|the|in|and|or|using|with|at|to|by|during|since|from|on)\b)[a-z]+[- ]?\s+){0,2}(?:${allUnits})\b)`, 'i');
const compactMetric = /\b\d+(?:[,.]\d+)*\s*(?:km|cm|mm|ml|kg|m)\b/i;
const amount = new RegExp(String.raw`[$₹£€]\s*${number}\b|\b(?:USD|INR|GBP|EUR)\s*${number}\b`, 'i');

export function hasMeasurableDetail(text: string): boolean {
  const quantities = text.replace(/\b(?:Python|Node(?:\.js)?|Java|JavaScript|TypeScript|React|Angular|Microsoft|Office|Windows|ISO|SOC|HTTP|TLS|BS|EN|IEC|NFPA|model|version|v)\s*[- ]?\d+(?:[.,]\d+)*\b/gi, 'identifier')
    .replace(/\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(?:19|20)\d{2}\b/gi, 'reporting period')
    .replace(/\b(?:FY\s*\d{4}|(?:19|20)\d{2}(?=\s+(?:annual|quarterly|monthly|weekly|daily|safety|tax|financial|compliance|audit)\b))\b/gi, 'reporting period');
  return scale.test(quantities) || compactMetric.test(quantities) || amount.test(quantities);
}

export function hasMeasuredReduction(text: string): boolean {
  const reduction = /\b(?:cut|cutting|reducing)\b[^.!?;\n]{0,160}\b(?:by|from|to)\s+([^;\n]+)/i.exec(text);
  return !!reduction && hasMeasurableDetail(reduction[1]!);
}
