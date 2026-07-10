// backend/src/modules/external-employees/external-employees.service.ts
// ⚠️ PUNTO DI INTEGRAZIONE FUTURA (RF-P03): oggi mock in-memory; domani questa
// classe chiamerà l'API HR reale MANTENENDO la stessa interfaccia (search,
// findById). Nessun altro punto del codice dovrà cambiare.
import { Injectable } from '@nestjs/common';

export interface ExternalEmployee {
  externalEmployeeId: string;
  firstName: string;
  lastName: string;
  email: string;
  branchName: string;
}

const MOCK_EMPLOYEES: ExternalEmployee[] = [
  { externalEmployeeId: 'EXT-0001', firstName: 'Giulia', lastName: 'Rossi', email: 'giulia.rossi@example.com', branchName: 'Milano Centro' },
  { externalEmployeeId: 'EXT-0002', firstName: 'Marco', lastName: 'Bianchi', email: 'marco.bianchi@example.com', branchName: 'Milano Centro' },
  { externalEmployeeId: 'EXT-0003', firstName: 'Sara', lastName: 'Esposito', email: 'sara.esposito@example.com', branchName: 'Roma EUR' },
  { externalEmployeeId: 'EXT-0004', firstName: 'Luca', lastName: 'Ferrari', email: 'luca.ferrari@example.com', branchName: 'Torino Lingotto' },
];

@Injectable()
export class ExternalEmployeesService {
  async search(query: string): Promise<ExternalEmployee[]> {
    const q = query.toLowerCase();
    return MOCK_EMPLOYEES.filter(
      (e) =>
        e.firstName.toLowerCase().includes(q) ||
        e.lastName.toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q),
    );
  }

  async findById(externalEmployeeId: string): Promise<ExternalEmployee | null> {
    return MOCK_EMPLOYEES.find((e) => e.externalEmployeeId === externalEmployeeId) ?? null;
  }
}
