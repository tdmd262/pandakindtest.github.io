// This file centralizes the configuration variables for Google APIs.
// It retrieves the API Key and Client ID from environment variables,
// which are assumed to be provided in the execution environment.

export const GOOGLE_API_KEY = process.env.API_KEY;

// IMPORTANT: For OAuth to work, a Google Client ID is necessary.
// The user will now provide this via the application's UI.
