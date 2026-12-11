// Resets the password of ONE student account so the mobile app can log in.
//
// Usage (from the backend folder, with XAMPP MySQL running):
//
//   node src/reset-test-password.js
//   node src/reset-test-password.js 225150400111002 mypassword
//
// Defaults: student_id 225150400111001, password "password123".
// It changes exactly one row: users.password_hash of that student's user.
// It never creates or deletes anything.

import 'dotenv/config';

import sequelize from './config/database.js';
import { User, Student } from './models/index.js';

async function loadHasher() {
    // The project imports `bcrypt` elsewhere, but package.json lists
    // `bcryptjs`. Use whichever one is installed.
    try {
        return (await import('bcrypt')).default;
    } catch {
        return (await import('bcryptjs')).default;
    }
}

async function main() {
    const [studentId = '225150400111001', password = 'password123'] =
        process.argv.slice(2);

    if (password.length < 6) {
        throw new Error('Password must be at least 6 characters.');
    }

    const student = await Student.findOne({ where: { studentId } });
    if (!student) {
        throw new Error(`No student with student_id "${studentId}".`);
    }

    const user = await User.findByPk(student.userId);
    if (!user) {
        throw new Error(`Student ${studentId} has no matching user account.`);
    }

    const bcrypt = await loadHasher();
    user.passwordHash = await bcrypt.hash(password, 12);
    await user.save();

    console.log('Password updated.');
    console.log(`  student_id : ${student.studentId}`);
    console.log(`  name       : ${student.fullName}`);
    console.log(`  user email : ${user.email}`);
    console.log(`  password   : ${password}`);
}

main()
    .catch((error) => {
        console.error('Failed:', error.message);
        process.exitCode = 1;
    })
    .finally(() => sequelize.close());
