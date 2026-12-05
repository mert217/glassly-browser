import './platform/bootstrap';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

document.documentElement.dataset.platform = window.glassly.platform;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <div className="aurora" />
    <App />
  </React.StrictMode>
);
