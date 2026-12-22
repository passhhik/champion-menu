// В поле порции дробная часть отделяется запятой. Точки после единиц не печатаются.
// При вводе не обрезаем пробелы, чтобы можно было дописать единицу после числа.
export function cleanPortion(value) {
  return String(value ?? "")
    .replace(/(\d)\.(?=\d)/g, "$1,")
    .replace(/[ \t\u00A0]*\.+/g, "");
}

export function normalizePortions(model) {
  for (const menu of Object.values(model.menus)) {
    for (const section of menu.sections) for (const item of section.items) {
      for (const row of item.rows) row.weight = cleanPortion(row.weight).trim();
    }
  }
  return model;
}
