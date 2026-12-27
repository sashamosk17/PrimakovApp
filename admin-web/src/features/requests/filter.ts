/** «OPEN» — невыполненные: новые и в работе. */
export const matchesStatus = (status: string, filter: string) =>
  filter === "ALL" || (filter === "OPEN" ? status === "PENDING" || status === "IN_PROGRESS" : status === filter);
