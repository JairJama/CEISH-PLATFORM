import React from 'react';
import RegistrationForm from './RegistrationForm';
import { register } from '../../services/authService';

export const RegistrationPage: React.FC = () => {
  return (
  <RegistrationForm onSubmit={register} />
  );
};
