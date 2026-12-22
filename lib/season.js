// Московская полночь. Правило действует только в сезоне 2026–2027.
const start = Date.parse("2026-12-01T00:00:00+03:00");
const end = Date.parse("2027-02-01T00:00:00+03:00");

export function defaultTheme(now = Date.now()) {
  return now >= start && now < end ? "holiday" : "regular";
}

// Тема выбирается при открытии, а не по дате, указанной в книге.
export function openMenu(menu, now = Date.now()) {
  return {...menu, theme:defaultTheme(now)};
}
