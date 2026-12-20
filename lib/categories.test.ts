import test from "node:test";
import assert from "node:assert/strict";
import { categoryName, categoryOptions, sameCategory } from "./categories";
import { issueInTopic, topicHref, topicTree, findTopic } from "./browse";
import { problemRecord } from "./sourcing-payload";

test("case, whitespace and healthcare aliases share one category without merging mental health", () => {
  assert.deepEqual(categoryOptions(["environment", "Environment", " ENVIRONMENT ", "health", "Healthcare", "health care", "Mental Health", "food security"]), ["Environment", "Food Security", "Health", "Mental Health"]);
  assert.equal(categoryName("health-care"), "Health");
  assert.equal(sameCategory("HEALTH", "Healthcare"), true);
  assert.equal(sameCategory("Mental Health", "Health"), false);
});
test("topic links and legacy aliases use canonical membership", () => {
  const issues = [{ category: "healthcare" }, { category: "HEALTH" }, { category: "Mental Health" }];
  assert.equal(topicHref("Healthcare"), "/topics/health");
  assert.equal(topicHref("Food Security"), "/topics/food-security");
  assert.equal(topicHref("mental health"), "/topics/mental-health");
  assert.equal(findTopic(issues, "healthcare")?.count, 2);
  assert.equal(issueInTopic(issues[0], "health"), true);
  assert.equal(topicTree(issues).length, 2);
});

test("new problem writes normalize aliases before storage", () => {
  assert.equal(problemRecord({title:"Example problem", category:" healthcare "}).category,"Health");
});
