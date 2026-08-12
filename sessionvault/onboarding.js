/**
 * SessionVault — Onboarding Script
 * Handles the first-time user experience and get-started CTA.
 */

'use strict';

document.addEventListener('DOMContentLoaded', () => {
  const btnGetStarted = document.getElementById('btn-get-started');

  // Animate steps on scroll
  const steps = document.querySelectorAll('.ob-step');
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.style.opacity = '1';
        entry.target.style.transform = 'translateY(0)';
      }
    });
  }, { threshold: 0.2 });

  steps.forEach((step, i) => {
    step.style.opacity = '0';
    step.style.transform = 'translateY(20px)';
    step.style.transition = `opacity 400ms ease ${i * 100}ms, transform 400ms ease ${i * 100}ms`;
    observer.observe(step);
  });

  // Get started button
  if (btnGetStarted) {
    btnGetStarted.addEventListener('click', async () => {
      // Close this tab — the user can open the side panel from the toolbar
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tab) {
          // Try to open side panel first
          try {
            await chrome.sidePanel.open({ windowId: tab.windowId });
          } catch (e) {
            // Side panel may not be available from this context
          }
          chrome.tabs.remove(tab.id);
        }
      } catch (e) {
        // If tab API not available, just close the window
        window.close();
      }
    });
  }

  // Keyboard shortcut hints — detect Mac
  const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
  if (isMac) {
    document.querySelectorAll('kbd').forEach(kbd => {
      kbd.textContent = kbd.textContent
        .replace('Ctrl+', '⌘')
        .replace('Ctrl', '⌘');
    });
  }
});
