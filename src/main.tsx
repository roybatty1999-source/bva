import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

const radiceApp = document.getElementById('root')!;

ReactDOM.createRoot(radiceApp).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
