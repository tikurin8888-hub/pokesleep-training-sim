/** この端末の日付（2027-01-31）。toISOString は世界標準時なので、日本では朝9時まで前の日になる */
export const localDate = (d = new Date()) =>
  [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
