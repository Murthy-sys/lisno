import { StrictMode, useLayoutEffect } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MilestoneViewport } from "./MilestoneViewport";
const toast = { id: "one", title: "Estimate approved", milestoneKind: "estimate_approved" as const, focusOrigin: null };
let reduced = false;
let listener: (() => void) | undefined;
const remove = vi.fn();
beforeEach(() => {
  vi.useFakeTimers(); reduced = false; listener = undefined; remove.mockClear();
  vi.stubGlobal("matchMedia", () => ({ get matches() { return reduced; }, addEventListener: (_: string, fn: () => void) => { listener = fn; }, removeEventListener: remove }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const gif = () => document.querySelector<HTMLImageElement>(".milestone-art__gif");
const setup = (dismiss = vi.fn()) => ({ ...render(<MilestoneViewport toast={toast} onDismiss={dismiss} />), dismiss });
it("plays once then shows the static tick for two seconds and completes despite hover/focus", () => {
  const {dismiss}=setup(); expect(gif()).toHaveAttribute("src", "/media/milestone-congratulations.gif");
  expect(document.querySelector(".milestone-success-tick")).toBeInTheDocument();
  fireEvent.load(gif()!); act(() => vi.advanceTimersByTime(1649)); expect(gif()).not.toBeNull();
  fireEvent.pointerEnter(screen.getByRole("heading").closest("article")!);
  screen.getByRole("button").focus();
  act(() => vi.advanceTimersByTime(1)); expect(gif()).toBeNull();
  expect(document.querySelector(".milestone-success-tick")).toBeInTheDocument();
  act(() => vi.advanceTimersByTime(1999)); expect(dismiss).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(1)); expect(dismiss).toHaveBeenCalledExactlyOnceWith("one");
});
it("uses a bounded static sequence for reduced motion and never restarts", () => {
  reduced = true; const {dismiss}=setup(); expect(gif()).toBeNull();
  act(() => { reduced = false; listener?.(); }); expect(gif()).toBeNull();
  act(() => vi.advanceTimersByTime(2000)); expect(dismiss).toHaveBeenCalledExactlyOnceWith("one");
});
it("switches immediately to static for a motion preference change without resetting its deadline", () => {
  const {dismiss}=setup(); fireEvent.load(gif()!);
  act(() => { reduced = true; listener?.(); }); expect(gif()).toBeNull();
  act(() => vi.advanceTimersByTime(1000));
  act(() => listener?.());
  act(() => vi.advanceTimersByTime(1000)); expect(dismiss).toHaveBeenCalledExactlyOnceWith("one");
});
it("falls back on image failure and cleans timers/listener on replacement and unmount", () => {
  const view = setup(); const oldImage=gif()!; fireEvent.load(oldImage); fireEvent.error(oldImage);
  expect(gif()).toBeNull(); expect(vi.getTimerCount()).toBe(1);
  act(() => vi.advanceTimersByTime(1000));
  view.rerender(<MilestoneViewport toast={{...toast,id:"two"}} onDismiss={view.dismiss} />);
  fireEvent.load(oldImage); fireEvent.error(oldImage);
  expect(gif()).not.toBeNull(); fireEvent.load(gif()!);
  act(() => vi.advanceTimersByTime(1000)); expect(view.dismiss).not.toHaveBeenCalled();
  view.unmount(); expect(vi.getTimerCount()).toBe(0); expect(remove).toHaveBeenCalled();
});
it("bounds stalled loading and ignores duplicate load events", () => {
  const {dismiss}=setup();
  act(() => vi.advanceTimersByTime(2999)); expect(gif()).not.toBeNull();
  act(() => vi.advanceTimersByTime(1)); expect(gif()).toBeNull();
  act(() => vi.advanceTimersByTime(2000)); expect(dismiss).toHaveBeenCalledExactlyOnceWith("one");
});
it("does not extend playback on repeated load events", () => {
  const {dismiss}=setup();fireEvent.load(gif()!);
  act(()=>vi.advanceTimersByTime(1000));fireEvent.load(gif()!);
  act(()=>vi.advanceTimersByTime(650));expect(gif()).toBeNull();
  act(()=>vi.advanceTimersByTime(2000));expect(dismiss).toHaveBeenCalledExactlyOnceWith("one");
});
it("cleans StrictMode replay timers and completes once", () => {
  const dismiss=vi.fn();render(<StrictMode><MilestoneViewport toast={toast} onDismiss={dismiss}/></StrictMode>);
  fireEvent.load(gif()!);act(()=>vi.advanceTimersByTime(3650));
  expect(dismiss).toHaveBeenCalledExactlyOnceWith("one");expect(vi.getTimerCount()).toBe(0);
});
it("does not take focus and retains accessible manual dismissal", () => {
  const dismiss = vi.fn();
  const trigger = document.createElement("button"); document.body.append(trigger); trigger.focus();
  render(<MilestoneViewport toast={toast} onDismiss={dismiss} />);
  expect(document.activeElement).toBe(trigger);
  fireEvent.click(screen.getByRole("button",{name:"Dismiss Estimate approved"}));
  expect(dismiss).toHaveBeenCalledWith("one"); trigger.remove();
});

it("handles an already-loaded image event during the layout phase before passive effects", () => {
  const dismiss=vi.fn();
  function CachedImageHarness() {
    useLayoutEffect(()=>{fireEvent.load(gif()!);},[]);
    return <MilestoneViewport toast={toast} onDismiss={dismiss}/>;
  }
  render(<CachedImageHarness/>);
  act(()=>vi.advanceTimersByTime(1650));expect(gif()).toBeNull();
  act(()=>vi.advanceTimersByTime(2000));expect(dismiss).toHaveBeenCalledExactlyOnceWith("one");
});
