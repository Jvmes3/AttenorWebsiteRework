(() => {
  'use strict';
  const mounted = new WeakMap();
  window.FacilitatorCharts = {
    render(root, { mode, session, reflection, label }) {
      if (!root || session?.type !== 'leadership' || session.analytics?.version !== 2) return false;
      if (mode === 'aggregate' && !session.analytics.ready) return false;
      if (mode === 'individual' && !reflection?.responseId) return false;
      const parameters = new URLSearchParams({ session: session.slug, mode });
      if (window.matchMedia?.('(max-width: 760px)')?.matches) parameters.set('compact', '1');
      if (mode === 'individual') parameters.set('response', reflection.responseId);
      const source = `/facilitator-charts/?${parameters}`;
      if (mounted.get(root) === source && root.querySelector('iframe')) return true;
      const wrapper = document.createElement('section');
      wrapper.className = 'streamlit-chart-panel';
      const frame = document.createElement('iframe');
      frame.className = 'streamlit-chart-frame';
      frame.title = mode === 'individual' ? `Interactive charts for ${label || 'selected calibration'}` : 'Interactive team calibration charts';
      frame.src = source;
      frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-downloads');
      frame.setAttribute('referrerpolicy', 'same-origin');
      wrapper.append(frame);
      root.replaceChildren(wrapper);
      mounted.set(root, source);
      return true;
    }
  };
})();
