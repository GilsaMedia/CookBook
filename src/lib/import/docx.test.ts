import { describe, expect, it } from "vitest";
import { readDocx } from "./docx";
import { makeZip } from "./zip-test-helper";

const docx = (body: string) =>
  makeZip({
    "[Content_Types].xml": "<Types/>",
    "word/document.xml": `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`,
  });

describe("readDocx", () => {
  it("joins a word Word split across runs, whatever attributes the runs carry", async () => {
    const [p] = await readDocx(
      docx(
        '<w:p w14:paraId="1A2B"><w:r w:rsidR="00AB12" w:rsidRPr="00CD34"><w:t>עוג</w:t></w:r>' +
          '<w:r w:rsidR="00EF56"><w:t xml:space="preserve">ת שוקולד</w:t></w:r></w:p>',
      ),
    );
    expect(p.text).toBe("עוגת שוקולד");
  });

  it("keeps tabs and line breaks as spaces between words", async () => {
    const [p] = await readDocx(
      docx("<w:p><w:r><w:t>מלח</w:t><w:tab/><w:t>פלפל</w:t><w:br/><w:t>שמן</w:t></w:r></w:p>"),
    );
    expect(p.text).toBe("מלח פלפל\nשמן");
  });
});
