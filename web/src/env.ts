import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
	API_URL: {
		description: 'Base URL of the Foldout API, such as http://localhost:8080',
		schema: (value) => new URL(value || 'http://localhost:8080').href
	}
});
