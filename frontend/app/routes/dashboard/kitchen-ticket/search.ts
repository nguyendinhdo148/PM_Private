/** Bỏ dấu để gõ "bo luc lac" vẫn tìm ra "Bò lúc lắc". */
const toSearchKey = (text: string) =>
  text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/đ/g, "d");

export const filterByName = <T extends { name: string }>(items: T[], search: string) => {
  const key = toSearchKey(search.trim());
  return key ? items.filter((item) => toSearchKey(item.name).includes(key)) : items;
};
