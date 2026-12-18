/** Satu team punya Leader Sales (`leaderId`) dan, opsional, Leader Specialist (`specialistLeaderId`). */
export const ledBy = (userId: string) => ({ $or: [{ leaderId: userId }, { specialistLeaderId: userId }] });
