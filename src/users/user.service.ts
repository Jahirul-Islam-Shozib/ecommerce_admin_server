import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model } from 'mongoose';
import { UserDocument, Users } from './schema/user.schema';

export class LoggedInUserDto {
  _id: string;
  name: string;
  company: string;
  employeeId: string | number;
  department: string;
  designation?: string | null;
  phone: string;
  email: string;
}

@Injectable()
export class UserService {
  constructor(
    @InjectModel(Users.name)
    private readonly userModel: Model<UserDocument>,
  ) {}

  private validatePassword(password?: string) {
    if (password === undefined || password === null) return;
    if (String(password).length < 6) {
      throw new BadRequestException('Password must be at least 6 characters long');
    }
  }

  private async ensureUniqueUser(
    user: Partial<Users>,
    excludeId?: string,
  ): Promise<void> {
    const checks: Array<{ field: keyof Users; value: any; message: string }> = [
      {
        field: 'employeeId',
        value: user.employeeId,
        message: 'A user with this employee ID already exists',
      },
      {
        field: 'email',
        value: user.email,
        message: 'A user with this email already exists',
      },
      {
        field: 'phone',
        value: user.phone,
        message: 'A user with this phone number already exists',
      },
    ];

    for (const check of checks) {
      if (
        check.value === undefined ||
        check.value === null ||
        check.value === ''
      )
        continue;
      const query: FilterQuery<UserDocument> = {
        [check.field]: check.value,
      } as any;
      if (excludeId) query._id = { $ne: excludeId } as any;
      const existing = await this.userModel
        .findOne(query)
        .select('_id')
        .lean()
        .exec();
      if (existing) {
        throw new ConflictException({
          statusCode: 409,
          error: 'Conflict',
          field: check.field,
          message: check.message,
        });
      }
    }
  }

  // ---------------------------
  // CREATE USER
  // ---------------------------
  async create(user: Users): Promise<Users> {
    this.validatePassword(user.password);
    await this.ensureUniqueUser(user);
    const created = new this.userModel(user);
    return created.save();
  }

  // ---------------------------
  // FIND ONE USER BY MONGO _id
  // ---------------------------
  async findOne(id: string): Promise<Users> {
    const user = await this.userModel.findById(id).exec();
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }

  // ---------------------------
  // UPDATE USER
  // ---------------------------
  async update(id: string, user: Partial<Users>): Promise<Users> {
    const existing = await this.userModel.findById(id).exec();
    if (!existing) {
      throw new NotFoundException('User not found');
    }

    this.validatePassword(user.password);
    await this.ensureUniqueUser(user, id);

    Object.assign(existing, user);
    return existing.save();
  }

  // ---------------------------
  // DELETE USER
  // ---------------------------
  async delete(id: string): Promise<void> {
    const res = await this.userModel.findByIdAndDelete(id).exec();
    if (!res) {
      throw new NotFoundException('User not found');
    }
  }

  // ---------------------------
  // PAGINATED LIST (POST /users/list)
  // ---------------------------
  async getAllByPagination(page: number, size: number, departments?: string[]) {
    const filter: FilterQuery<UserDocument> = {};

    if (departments && departments.length) {
      filter.department = { $in: departments };
    }

    const total = await this.userModel.countDocuments(filter);

    const data = await this.userModel
      .find(filter)
      .skip((page - 1) * size)
      .limit(size)
      .exec();

    return {
      data,
      total,
    };
  }

  // ---------------------------
  // FILTER LIST (GET /users)
  // ---------------------------
  async getUsersByFilters(
    pageNumber: number,
    pageSize: number,
    company?: string,
    department?: string,
  ) {
    const filter: FilterQuery<UserDocument> = {};

    if (company) {
      filter.company = company;
    }

    if (department) {
      filter.department = department;
    }

    const total = await this.userModel.countDocuments(filter);

    const data = await this.userModel
      .find(filter)
      .skip((pageNumber - 1) * pageSize)
      .limit(pageSize)
      .exec();

    return {
      total,
      data,
    };
  }

  async login(identifier: string, password: string): Promise<LoggedInUserDto> {
    // identifier can be phone OR email
    const user = await this.userModel
      .findOne({
        $or: [{ phone: identifier }, { email: identifier }],
      })
      .exec();

    if (!user) {
      throw new NotFoundException('User not found with this phone or email');
    }

    // (Plain text compare for now – later you can hash)
    if (user.password !== password) {
      throw new UnauthorizedException('Invalid password');
    }

    return {
      _id: user._id.toString(),
      name: user.name,
      company: user.company,
      employeeId: user.employeeId,
      department: user.department,
      designation: user.designation,
      phone: user.phone,
      email: user.email,
    };
  }
}
