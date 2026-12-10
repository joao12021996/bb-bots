import "../../model";
import { targetNews } from "./drama";

const hg = (id: number) => ({ id, name: `HG${id}` } as any);

describe("what an overheard alliance target means this week", () => {
    it("a target who's Head of Household is safe this week", () => {
        expect(targetNews(hg(0), 0, { hohId: 0, nomineeIds: [3, 4], final: false })).toBe(
            "They want you out, but they don't know you're Head of Household: you're safe this week."
        );
        expect(targetNews(hg(2), 0, { hohId: 2, nomineeIds: [], final: false })).toContain("Head of Household and safe this week");
    });

    it("once the nominations are in, a target off the block needs the veto used; after the ceremony, they're safe", () => {
        expect(targetNews(hg(0), 0, { nomineeIds: [3, 4], final: false })).toContain("if the veto gets used");
        expect(targetNews(hg(0), 0, { nomineeIds: [3, 4], final: true })).toBe("They wanted you out, but you're not on the block: you're safe this week.");
        expect(targetNews(hg(5), 0, { nomineeIds: [3, 4], final: true })).toBe("They wanted HG5 out, but HG5 isn't on the block.");
    });

    it("otherwise, plainly", () => {
        expect(targetNews(hg(0), 0, { nomineeIds: [], final: false })).toBe("They're coming after YOU.");
        expect(targetNews(hg(3), 0, { nomineeIds: [3, 4], final: false })).toBe("They're going after HG3.");
    });
});
