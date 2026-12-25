"""Typing into the PiP with Steam's on-screen keyboard.

Steam types into a browser view by moving the focus to it and sending a native
key each time; keys sent before the page has the focus again are lost
(measured 2026-12-15: typing "hola" gave "h"). While the keyboard writes into a
field of the PiP, each key is given to the page directly, in order, instead.
"""
from __future__ import annotations


# The field the keyboard writes into: remembered when the keyboard appears,
# released (blurred) when it goes away, if it still has the focus. Values,
# selection and submissions are never touched.
_DEEP_ACTIVE = """const deepActive = () => {
  let el = document.activeElement;
  while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
  return el;
};"""

TYPING_BEGIN = """(() => {
  %s
  const el = deepActive();
  const editable = !!el && el.isConnected && !el.disabled && !el.readOnly && (
    el.tagName === 'TEXTAREA' || el.isContentEditable ||
    (el.tagName === 'INPUT' && ['text','search','email','url','tel','password','number'].includes(el.type)));
  window.__steamPipTyping = editable ? el : null;
  return editable;
})()""" % _DEEP_ACTIVE

TYPING_END = """(() => {
  %s
  const field = window.__steamPipTyping;
  delete window.__steamPipTyping;
  if (field && field.isConnected && deepActive() === field) field.blur();
  return true;
})()""" % _DEEP_ACTIVE

_NAMED_KEYS = {"Backspace": 8, "Tab": 9, "Enter": 13, "ArrowLeft": 37, "ArrowRight": 39}


def key_events(key) -> list[tuple[str, dict]] | None:
    """Debugger commands that type one key of Steam's keyboard, or None to leave it to Steam."""
    if not isinstance(key, str) or not 1 <= len(key) <= 32:
        return None
    code = _NAMED_KEYS.get(key)
    if code is None:
        if len(key) > 1 and key[0].isupper() and key.isidentifier():
            return None  # A Steam key name this does not know.
        return [("Input.insertText", {"text": key})]
    down = {"type": "rawKeyDown", "key": key, "code": key, "windowsVirtualKeyCode": code}
    up = {"type": "keyUp", "key": key, "code": key, "windowsVirtualKeyCode": code}
    events = [("Input.dispatchKeyEvent", down)]
    if key == "Enter":
        events.append(("Input.dispatchKeyEvent", {"type": "char", "key": key, "text": "\r", "windowsVirtualKeyCode": code}))
    return events + [("Input.dispatchKeyEvent", up)]


