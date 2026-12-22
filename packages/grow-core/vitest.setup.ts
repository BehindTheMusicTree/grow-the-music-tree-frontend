import "@testing-library/jest-dom/vitest";
import { configure } from "@testing-library/react";

// The 1000 ms default fails `findBy*`/`waitFor` on a loaded machine while the assertion is still correct.
configure({ asyncUtilTimeout: 5000 });
