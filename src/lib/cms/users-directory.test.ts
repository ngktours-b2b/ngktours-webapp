import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildUsersDirectoryQuery,
  clampUsersDirectoryPage,
  clampUsersDirectoryPageSize,
  parseUsersDirectoryFilters,
  parseUsersDirectorySummary,
  USERS_DIRECTORY_DEFAULT_PAGE_SIZE,
  USERS_DIRECTORY_MAX_PAGE_SIZE,
} from "@/lib/cms/users-directory";

describe("users directory pagination helpers", () => {
  it("clamps page and page size to safe bounds", () => {
    assert.equal(clampUsersDirectoryPage(0), 1);
    assert.equal(clampUsersDirectoryPage(-3), 1);
    assert.equal(clampUsersDirectoryPage("2"), 2);
    assert.equal(clampUsersDirectoryPageSize(0), USERS_DIRECTORY_DEFAULT_PAGE_SIZE);
    assert.equal(clampUsersDirectoryPageSize(1000), USERS_DIRECTORY_MAX_PAGE_SIZE);
    assert.equal(clampUsersDirectoryPageSize(40), 40);
  });

  it("parses portal/status/search filters with defaults", () => {
    const filters = parseUsersDirectoryFilters({
      portal: "tms",
      tmsSubFilter: "b2b_agent",
      status: "active",
      search: "  sara  ",
      page: "2",
      pageSize: "50",
    });
    assert.deepEqual(filters, {
      portal: "tms",
      tmsSubFilter: "b2b_agent",
      status: "active",
      search: "sara",
      page: 2,
      pageSize: 50,
    });
  });

  it("rejects invalid status/subfilter values", () => {
    const filters = parseUsersDirectoryFilters({
      portal: "nope",
      tmsSubFilter: "hacked",
      status: "deleted",
      page: "abc",
    });
    assert.equal(filters.portal, "cms");
    assert.equal(filters.tmsSubFilter, "all");
    assert.equal(filters.status, "all");
    assert.equal(filters.page, 1);
  });

  it("builds stable query strings for pagination + filters", () => {
    assert.equal(
      buildUsersDirectoryQuery({
        portal: "cms",
        tmsSubFilter: "all",
        status: "all",
        search: "",
        page: 1,
        pageSize: USERS_DIRECTORY_DEFAULT_PAGE_SIZE,
      }),
      "?portal=cms",
    );

    assert.equal(
      buildUsersDirectoryQuery({
        portal: "tms",
        tmsSubFilter: "office_staff",
        status: "suspended",
        search: "admin",
        page: 3,
        pageSize: 50,
      }),
      "?portal=tms&tmsSub=office_staff&status=suspended&q=admin&page=3&pageSize=50",
    );
  });

  it("parses directory summary counts", () => {
    assert.deepEqual(
      parseUsersDirectorySummary({
        cms_count: 4,
        tms_office_count: 2,
        tms_agent_count: 9,
        tms_count: 11,
      }),
      {
        cmsCount: 4,
        tmsOfficeCount: 2,
        tmsAgentCount: 9,
        tmsCount: 11,
      },
    );

    assert.deepEqual(parseUsersDirectorySummary(null), {
      cmsCount: 0,
      tmsOfficeCount: 0,
      tmsAgentCount: 0,
      tmsCount: 0,
    });
  });
});
