import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  admin: vi.fn(),
  review: vi.fn(),
  revalidate: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(path);
  }),
}));

vi.mock("@/lib/risa-staff-session", () => ({ requireAdminSession: mocks.admin }));
vi.mock("@/lib/risa-course-enrolment", () => ({
  reviewCourseEnrolmentRequest: mocks.review,
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

import { reviewEnrolmentAction } from "../../src/app/admin/enrolment-requests/actions";

const courseId = "11111111-1111-4111-8111-111111111111";
const studentId = "22222222-2222-4222-8222-222222222222";

function form(decision = "approved", course = courseId, student = studentId) {
  const data = new FormData();
  data.set("courseId", course);
  data.set("studentId", student);
  data.set("decision", decision);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.admin.mockResolvedValue({ token: "admin-jwt" });
  mocks.review.mockResolvedValue(true);
});

describe("enrolment review server action", () => {
  it("requires administrator access before doing anything else", async () => {
    mocks.admin.mockRejectedValueOnce(new Error("denied"));
    await expect(reviewEnrolmentAction(form())).rejects.toThrow("denied");
    expect(mocks.review).not.toHaveBeenCalled();
  });

  it.each([
    form("bad"),
    form("approved", "bad"),
    form("approved", courseId, "bad"),
    new FormData(),
  ])("rejects malformed requests", async (data) => {
    await expect(reviewEnrolmentAction(data)).rejects.toThrow("result=invalid");
    expect(mocks.review).not.toHaveBeenCalled();
  });

  it("does not revalidate when the transaction fails", async () => {
    mocks.review.mockResolvedValueOnce(false);
    await expect(reviewEnrolmentAction(form())).rejects.toThrow("result=failed");
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });

  it.each(["approved", "declined"])(
    "revalidates after a successful %s",
    async (decision) => {
      await expect(reviewEnrolmentAction(form(decision))).rejects.toThrow(
        "result=" + decision,
      );
      expect(mocks.review).toHaveBeenCalledWith("admin-jwt", {
        courseId,
        studentId,
        decision,
      });
      expect(mocks.revalidate).toHaveBeenCalledTimes(3);
      expect(mocks.revalidate).toHaveBeenCalledWith("/students/courses/" + courseId);
    },
  );
});
