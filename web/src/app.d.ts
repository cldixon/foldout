// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		// interface Error {}
		// interface Locals {}
		interface PageData {
			/** The manual that the page belongs to, when it belongs to one. */
			manual?: import('#lib/types.ts').ManualSummary;
		}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
