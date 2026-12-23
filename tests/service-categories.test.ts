import { describe, expect, it } from "vitest"
import { parseServiceCategories } from "@/lib/service-categories"

describe("parseServiceCategories", () => {
  it("mantém só categorias oficiais, sem repetir, na ordem oficial", () => {
    expect(parseServiceCategories(["Técnico de Informática", "Pedreiro", "Hacker", 42, "Pedreiro"])).toEqual([
      "Pedreiro",
      "Técnico de Informática",
    ])
  })

  it("rejeita entrada que não é lista", () => {
    expect(parseServiceCategories("Pedreiro")).toBeNull()
    expect(parseServiceCategories(undefined)).toBeNull()
  })
})
