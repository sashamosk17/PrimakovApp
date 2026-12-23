export function latest() {
  let version = 0;
  return () => {
    const request = ++version;
    return () => request === version;
  };
}

export function schoolDate(date = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Moscow" }).format(date);
}
