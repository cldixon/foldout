export const plural = (n: number, word: string, many = `${word}s`) =>
	`${n.toLocaleString('en')} ${n === 1 ? word : many}`;
