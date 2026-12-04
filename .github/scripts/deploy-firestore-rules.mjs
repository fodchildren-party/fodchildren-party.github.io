import { readFile } from "node:fs/promises";

const projectId = process.env.FIREBASE_PROJECT_ID;
const accessToken = process.env.FIREBASE_ACCESS_TOKEN;

if (!projectId || !accessToken) {
  throw new Error("FIREBASE_PROJECT_ID and FIREBASE_ACCESS_TOKEN are required.");
}

const apiRoot = "https://firebaserules.googleapis.com/v1";
const rulesSource = await readFile("firestore.rules", "utf8");

async function request(method, path, body) {
  const response = await fetch(`${apiRoot}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  const responseText = await response.text();
  let responseBody;
  try {
    responseBody = responseText ? JSON.parse(responseText) : {};
  } catch {
    responseBody = { message: responseText };
  }

  if (!response.ok) {
    const error = new Error(responseBody.error?.message ?? responseBody.message ?? `HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }

  return responseBody;
}

const ruleset = await request("POST", `/projects/${projectId}/rulesets`, {
  source: {
    files: [{ name: "firestore.rules", content: rulesSource }],
  },
});

if (!ruleset.name) {
  throw new Error("Firebase Rules API did not return a ruleset name.");
}

const releaseName = `projects/${projectId}/releases/cloud.firestore`;
const release = {
  name: releaseName,
  rulesetName: ruleset.name,
};

try {
  await request("PATCH", `/${releaseName}?updateMask=rulesetName`, {
    release,
    updateMask: "rulesetName",
  });
} catch (error) {
  if (error.status !== 404) throw error;
  await request("POST", `/projects/${projectId}/releases`, release);
}

console.log(`Published ${ruleset.name} to ${releaseName}.`);
