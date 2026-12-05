// Authored before the scoring correction. Literal labels describe the supplied
// text, not hiring suitability. These are development cases, not calibration.
export const occupationActivities = [
  { occupation: 'electrical trades', text: 'Installed 120 metres of cable for four commercial premises using approved circuit drawings.', measurement: true, outcome: false },
  { occupation: 'electrical trades', text: 'Diagnosed recurring faults in three distribution boards and restored power for the workshop.', measurement: true, outcome: true },
  { occupation: 'apprenticeship', text: 'Completed inspection records for 24 client sites using the documented test procedure.', measurement: true, outcome: false },
  { occupation: 'apprenticeship', text: 'Supervised two apprentices during safe isolation exercises using the training checklist.', measurement: true, outcome: false },
  { occupation: 'construction', text: 'Fabricated 40 steel components for a loading platform using the approved technical drawings.', measurement: true, outcome: false },
  { occupation: 'construction', text: 'Surveyed 12 properties for structural defects and documented findings for the engineering team.', measurement: true, outcome: false },
  { occupation: 'healthcare', text: 'Administered prescribed medication to twenty patients per shift using the clinical safety protocol.', measurement: true, outcome: false },
  { occupation: 'healthcare', text: 'Triaged 35 referrals for the community clinic and shortened waiting time by two days.', measurement: true, outcome: true },
  { occupation: 'teaching', text: 'Tutored 16 learners in mathematics using individually reviewed practice activities.', measurement: true, outcome: false },
  { occupation: 'teaching', text: 'Assessed student work using a shared marking rubric and clarified feedback for families.', measurement: false, outcome: false },
  { occupation: 'hospitality', text: 'Cooked 180 meals per service using allergen controls for the school kitchen.', measurement: true, outcome: false },
  { occupation: 'hospitality', text: 'Sanitized equipment between shifts and prevented cross contamination through separate preparation areas.', measurement: false, outcome: true },
  { occupation: 'logistics', text: 'Dispatched 65 shipments per week and documented handovers for the warehouse team.', measurement: true, outcome: false },
  { occupation: 'logistics', text: 'Loaded eight vehicles per shift using the approved weight and safety checklist.', measurement: true, outcome: false },
  { occupation: 'manufacturing', text: 'Calibrated six machines using traceable reference equipment for the production team.', measurement: true, outcome: false },
  { occupation: 'manufacturing', text: 'Welded 28 joints for structural frames using the specified quality control procedure.', measurement: true, outcome: false },
  { occupation: 'accounting', text: 'Reconciled 240 invoices per month and recovered £4,200 in duplicate payments for the business.', measurement: true, outcome: true },
  { occupation: 'accounting', text: 'Audited the payroll register using approved source records for the finance team.', measurement: false, outcome: false },
  { occupation: 'customer support', text: 'Answered 45 customer calls per day and resolved disputed deliveries using order records.', measurement: true, outcome: true },
  { occupation: 'customer support', text: 'Escalated technical incidents to the specialist team using documented support procedures.', measurement: false, outcome: false },
  { occupation: 'research', text: 'Collected 75 samples for the laboratory using the approved handling protocol.', measurement: true, outcome: false },
  { occupation: 'research', text: 'Interviewed twelve participants and synthesized their feedback for the research team.', measurement: true, outcome: false },
  { occupation: 'design', text: 'Illustrated 14 posters for a community exhibition using the agreed visual brief.', measurement: true, outcome: false },
  { occupation: 'design', text: 'Edited documentation for colleagues and clarified the installation instructions for customers.', measurement: false, outcome: false },
] as const;

export function activityResume(activities: readonly string[], occupation = 'Operations Assistant'): string {
  return `Taylor Example\ntaylor@example.com | +1 (202) 555-0168\nSUMMARY\nPractical experience working with colleagues through documented processes and reviewed source records.\nEXPERIENCE\n${occupation} | Fictional Organization | January 2022 - Present\n${activities.map(text => '- ' + text).join('\n')}\nEDUCATION\nDiploma in Professional Practice | Fictional College | 2021\nSKILLS\nDocumentation, quality checks, communication, record keeping\n`;
}
