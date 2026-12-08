// The line test's made-up students (reviewer/eval/lineTest.ts): their ids
// all start with this. A small module of its own, so the scheduled function
// can tell their sentences apart without loading the line test.
export const LINE_TEST_ID_PREFIX = "linetest-";
export const LINE_TEST_STUDENT = new RegExp(`^${LINE_TEST_ID_PREFIX}`);
export const isLineTestStudent = (gid: string | undefined) => !!gid && LINE_TEST_STUDENT.test(gid);
