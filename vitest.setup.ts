import "@testing-library/jest-dom";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// O executor roda a suíte num processo só, e o Testing Library fica em cache entre os arquivos: a
// limpeza automática dele só era ligada no primeiro. Este arquivo roda a cada arquivo de teste.
afterEach(cleanup);
